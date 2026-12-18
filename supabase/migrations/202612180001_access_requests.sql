begin;
create table public.access_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null, display_name text not null check(length(btrim(display_name)) between 1 and 90),
  status text not null default 'pending' check(status in ('pending','approved','denied')),
  requested_at timestamptz not null default now(), reviewed_at timestamptz,
  reviewed_by uuid references public.members(id)
);
alter table public.access_requests enable row level security;
revoke all on public.access_requests from anon, authenticated;
grant select on public.access_requests to authenticated;
create policy access_requests_read on public.access_requests for select to authenticated using (
  user_id=auth.uid() or private.can('admin')
);

create or replace function private.before_user_created(event jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when event->'user'->'app_metadata'->>'provider'='email' or exists (
    select 1 from public.invitations i where i.email=lower(btrim(event->'user'->>'email'))
      and i.redeemed_at is null and i.revoked_at is null and i.expires_at>now()
  ) then '{}'::jsonb
  else jsonb_build_object('error',jsonb_build_object('http_code',403,'message','An active chapter invitation is required.')) end
$$;

create function public.chapter_request_access() returns void language plpgsql security definer set search_path = '' as $$
declare account auth.users;
begin
  select * into account from auth.users where id=auth.uid();
  if account.email_confirmed_at is null or account.raw_app_meta_data->>'provider' is distinct from 'email' then
    raise exception 'Verify the email address for your password account first.';
  end if;
  if exists(select 1 from public.members where auth_user_id=account.id) then return; end if;
  insert into public.access_requests(user_id,email,display_name)
    values(account.id,lower(account.email),left(coalesce(nullif(btrim(account.raw_user_meta_data->>'display_name'),''),'Chapter applicant'),90))
    on conflict(user_id) do nothing;
end
$$;

create function public.chapter_review_access(p_user uuid,p_approved boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare reviewer uuid; application public.access_requests; new_member uuid;
begin
  perform private.require('admin');
  if p_approved is null then raise exception 'Choose a review decision.'; end if;
  reviewer:=private.actor();
  select * into application from public.access_requests where user_id=p_user for update;
  if application.status is distinct from 'pending' then raise exception 'This request is no longer pending.'; end if;
  if p_approved then
    perform 1 from auth.users u where u.id=p_user and lower(u.email)=application.email and u.email_confirmed_at is not null
      and u.raw_app_meta_data->>'provider'='email' for update;
    if not found then raise exception 'The verified email changed. This request cannot be approved.'; end if;
    if exists(select 1 from public.members where auth_user_id=p_user) then raise exception 'This account already has a chapter membership.'; end if;
    insert into public.members(auth_user_id,display_name) values(p_user,application.display_name) returning id into new_member;
    insert into public.member_contacts values(new_member,application.email,false);
    insert into public.member_roles values(new_member,'member');
  end if;
  update public.access_requests set status=case when p_approved then 'approved' else 'denied' end,
    reviewed_at=now(),reviewed_by=reviewer where user_id=p_user;
  perform private.log(case when p_approved then 'access.approved' else 'access.denied' end,p_user);
end
$$;

create function public.chapter_password_recovery_allowed(p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from auth.users where lower(email)=lower(btrim(p_email))
    and email_confirmed_at is not null and raw_app_meta_data->>'provider'='email')
$$;

alter table public.invitations add column code_version smallint not null default 1,
  add column failed_attempts integer not null default 0, add column blocked_until timestamptz;
create table private.invitation_key (id boolean primary key check(id), secret bytea not null);
insert into private.invitation_key values(true,extensions.gen_random_bytes(32));
revoke all on private.invitation_key from public,anon,authenticated;
create function private.invitation_code() returns text language plpgsql set search_path = '' as $$
declare alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; code text := '';
begin
  for i in 1..6 loop
    code:=code||substr(alphabet,(get_byte(extensions.gen_random_bytes(1),0)%32)+1,1);
  end loop;
  return code;
end
$$;
create function private.invitation_digest(p_email text,p_code text) returns bytea language sql stable set search_path = '' as $$
  select extensions.hmac(convert_to(p_email||':'||upper(p_code),'UTF8'),secret,'sha256') from private.invitation_key
$$;
revoke execute on function private.invitation_code(),private.invitation_digest(text,text) from public,anon,authenticated;

create or replace function public.chapter_invite(p_email text,p_role text) returns text language plpgsql security definer set search_path = '' as $$
declare code text; invite_id uuid; email_address text:=lower(btrim(p_email)); fingerprint bytea;
begin
  perform private.require('admin');
  if length(email_address)>254 or email_address !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Enter a valid email address.';
  end if;
  perform pg_advisory_xact_lock(79328611);
  update public.invitations set revoked_at=now() where email=email_address and revoked_at is null and redeemed_at is null;
  loop
    code:=private.invitation_code();
    fingerprint:=private.invitation_digest(email_address,code);
    exit when not exists(select 1 from public.invitations where token_hash=fingerprint);
  end loop;
  insert into public.invitations(email,token_hash,role_id,expires_at,created_by,code_version)
    values(email_address,fingerprint,p_role,now()+interval '7 days',private.actor(),2) returning id into invite_id;
  perform private.log('invitation.created',invite_id);
  return code;
end
$$;
-- Keep the old RPC usable during deployment and by unexpired legacy links.
alter function public.chapter_redeem(text,text) rename to chapter_redeem_legacy;
revoke execute on function public.chapter_redeem_legacy(text,text) from public,anon,authenticated;

create function public.chapter_redeem(p_token text,p_name text) returns boolean language plpgsql security definer set search_path = '' as $$
declare invitation public.invitations; email_address text; new_member uuid; token text:=btrim(coalesce(p_token,''));
begin
  if auth.uid() is null or not exists(select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]')) amr
    where amr->>'method'='oauth') then return false; end if;
  select lower(u.email) into email_address from auth.users u join auth.identities i on i.user_id=u.id
    where u.id=auth.uid() and u.email_confirmed_at is not null and i.provider in ('google','azure')
      and lower(i.identity_data->>'email')=lower(u.email) and i.identity_data->>'email_verified'='true' limit 1;
  if email_address is null or exists(select 1 from public.members where auth_user_id=auth.uid()) then return false; end if;
  if token ~ '^[0-9a-f]{64}$' then
    perform public.chapter_redeem_legacy(token,p_name);
    return true;
  end if;
  if upper(token) !~ '^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$' then return false; end if;
  select * into invitation from public.invitations where email=email_address and code_version=2
    and expires_at>clock_timestamp() and revoked_at is null and redeemed_at is null for update;
  if invitation.id is null or invitation.blocked_until>clock_timestamp() then return false; end if;
  if invitation.token_hash<>private.invitation_digest(email_address,token) then
    update public.invitations set failed_attempts=case when failed_attempts>=4 then 0 else failed_attempts+1 end,
      blocked_until=case when failed_attempts>=4 then clock_timestamp()+interval '15 minutes' end where id=invitation.id;
    return false;
  end if;
  if exists(select 1 from public.members where auth_user_id=auth.uid()) then return false; end if;
  insert into public.members(auth_user_id,display_name) values(auth.uid(),btrim(p_name)) returning id into new_member;
  insert into public.member_contacts values(new_member,email_address,false);
  insert into public.member_roles values(new_member,invitation.role_id);
  update public.invitations set redeemed_at=clock_timestamp() where id=invitation.id;
  insert into public.audit_events(actor_id,action,target_id) values(new_member,'invitation.redeemed',invitation.id);
  return true;
end
$$;
revoke execute on function public.chapter_request_access(),public.chapter_review_access(uuid,boolean),
  public.chapter_password_recovery_allowed(text),public.chapter_redeem(text,text) from public,anon;
grant execute on function public.chapter_request_access(),public.chapter_review_access(uuid,boolean),public.chapter_redeem(text,text)
  to authenticated;
grant execute on function public.chapter_password_recovery_allowed(text) to anon,authenticated;
notify pgrst, 'reload schema';
commit;

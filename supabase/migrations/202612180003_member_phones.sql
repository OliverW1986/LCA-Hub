begin;

-- A separate relation keeps phone numbers out of shared directory contact data.
create table public.member_phones (
  member_id uuid primary key references public.members(id) on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$')
);
alter table public.member_phones enable row level security;
revoke all on public.member_phones from public,anon,authenticated;
grant select on public.member_phones to authenticated;
create policy member_phones_read on public.member_phones for select to authenticated
  using (member_id=private.actor() or private.can('admin'));

alter table public.access_requests add column phone text check (phone ~ '^\+[1-9][0-9]{7,14}$');

create function private.save_member_phone(p_member uuid,p_phone text) returns void
language plpgsql set search_path = '' as $$
begin
  if p_phone is null then
    delete from public.member_phones where member_id=p_member;
  elsif p_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Enter a phone number with its country code.';
  else
    insert into public.member_phones(member_id,phone) values(p_member,p_phone)
      on conflict(member_id) do update set phone=excluded.phone;
  end if;
end
$$;
revoke execute on function private.save_member_phone(uuid,text) from public,anon,authenticated;

create or replace function public.chapter_request_access() returns void language plpgsql security definer set search_path = '' as $$
declare account auth.users;
begin
  select * into account from auth.users where id=auth.uid();
  if account.email_confirmed_at is null or account.raw_app_meta_data->>'provider' is distinct from 'email' then
    raise exception 'Verify the email address for your password account first.';
  end if;
  if exists(select 1 from public.members where auth_user_id=account.id) then return; end if;
  insert into public.access_requests(user_id,email,display_name,phone)
    values(account.id,lower(account.email),left(coalesce(nullif(btrim(account.raw_user_meta_data->>'display_name'),''),'Chapter applicant'),90),
      case when (account.raw_user_meta_data->>'chapter_phone') ~ '^\+[1-9][0-9]{7,14}$'
        then account.raw_user_meta_data->>'chapter_phone' end)
    on conflict(user_id) do nothing;
end
$$;

create or replace function public.chapter_review_access(p_user uuid,p_approved boolean) returns void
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
    if application.phone is not null then
      perform private.save_member_phone(new_member,application.phone);
    end if;
  end if;
  update public.access_requests set phone=null,status=case when p_approved then 'approved' else 'denied' end,
    reviewed_at=now(),reviewed_by=reviewer where user_id=p_user;
  perform private.log(case when p_approved then 'access.approved' else 'access.denied' end,p_user);
end
$$;

-- Keep the two-argument RPC available for clients during the rollout.
create function public.chapter_redeem(p_token text,p_name text,p_phone text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Enter a phone number with its country code.';
  end if;
  if not public.chapter_redeem(p_token,p_name) then return false; end if;
  perform private.save_member_phone((select id from public.members where auth_user_id=auth.uid()),p_phone);
  return true;
end
$$;

create function public.chapter_set_phone(p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require(null);
  perform private.save_member_phone(private.actor(),p_phone);
end
$$;

create function public.chapter_edit_member_profile(p_member uuid,p_name text,p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require('admin');
  if length(btrim(coalesce(p_name,''))) not between 1 and 90 then
    raise exception 'Enter a display name between 1 and 90 characters.';
  end if;
  update public.members set display_name=btrim(p_name) where id=p_member;
  if not found then raise exception 'Member not found.'; end if;
  perform private.save_member_phone(p_member,p_phone);
  perform private.log('member.profile_updated',p_member);
end
$$;

revoke execute on function public.chapter_redeem(text,text,text),public.chapter_set_phone(text),
  public.chapter_edit_member_profile(uuid,text,text) from public,anon;
grant execute on function public.chapter_redeem(text,text,text),public.chapter_set_phone(text),
  public.chapter_edit_member_profile(uuid,text,text) to authenticated;
notify pgrst, 'reload schema';
commit;

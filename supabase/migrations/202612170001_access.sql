begin;
create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated, supabase_auth_admin;
revoke create on schema public from public;
create extension if not exists pgcrypto with schema extensions;

create table public.members (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'suspended')),
  display_name text not null check (length(btrim(display_name)) between 1 and 90),
  listed boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.member_contacts (
  member_id uuid primary key references public.members(id),
  email text not null,
  share_email boolean not null default false
);
create table public.roles (id text primary key, label text not null);
create table public.role_capabilities (
  role_id text references public.roles(id), capability text, primary key(role_id, capability)
);
create table public.member_roles (
  member_id uuid references public.members(id), role_id text references public.roles(id), primary key(member_id, role_id)
);
insert into public.roles values ('admin','Administrator'), ('officer','Officer'), ('member','Member');
insert into public.role_capabilities values ('admin','admin'), ('admin','officer'), ('officer','officer');

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(btrim(email))),
  token_hash bytea not null unique,
  role_id text not null references public.roles(id),
  expires_at timestamptz not null,
  redeemed_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references public.members(id)
);
create index invitations_email on public.invitations(email) where redeemed_at is null and revoked_at is null;
create table public.groups (id uuid primary key default gen_random_uuid(), name text not null unique);
create table public.group_members (
  group_id uuid references public.groups(id), member_id uuid references public.members(id), primary key(group_id, member_id)
);
create table public.audiences (
  id uuid primary key default gen_random_uuid(), name text not null unique, chapter_wide boolean not null default false
);
create table public.audience_roles (
  audience_id uuid references public.audiences(id), role_id text references public.roles(id), primary key(audience_id, role_id)
);
create table public.audience_groups (
  audience_id uuid references public.audiences(id), group_id uuid references public.groups(id), primary key(audience_id, group_id)
);
create table public.audience_members (
  audience_id uuid references public.audiences(id), member_id uuid references public.members(id), primary key(audience_id, member_id)
);
insert into public.audiences(id,name,chapter_wide) values
  ('00000000-0000-4000-8000-000000000001','All active members',true),
  ('00000000-0000-4000-8000-000000000002','Officers',false);
insert into public.audience_roles values
  ('00000000-0000-4000-8000-000000000002','admin'),('00000000-0000-4000-8000-000000000002','officer');
create table public.chapter_settings (
  id boolean primary key default true check (id), chapter_name text not null, time_zone text not null default 'America/Chicago'
);
insert into public.chapter_settings(chapter_name) values ('Lambda Chi Alpha');
create table public.audit_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references public.members(id),
  action text not null, target_id uuid
);

create function private.raw_member() returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.members where auth_user_id = auth.uid() and status = 'active'
$$;
create function private.actor() returns uuid language sql stable security definer set search_path = '' as $$
  select private.raw_member() where
    auth.jwt()->>'aal' = 'aal2' or not exists (
      select 1 from public.member_roles r join public.role_capabilities c using(role_id) where r.member_id = private.raw_member()
    )
$$;
create function private.can(p_capability text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal' = 'aal2', false) and exists (
    select 1 from public.member_roles r join public.role_capabilities c using(role_id)
    where r.member_id = private.actor() and c.capability = p_capability
  )
$$;
create function private.in_audience(p_audience uuid, p_member uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select p_member is not null and exists (
    select 1 from public.audiences a where a.id = p_audience and (
      a.chapter_wide or exists(select 1 from public.audience_members m where m.audience_id = a.id and m.member_id = p_member)
      or exists(select 1 from public.audience_roles x join public.member_roles r using(role_id) where x.audience_id = a.id and r.member_id = p_member)
      or exists(select 1 from public.audience_groups x join public.group_members g using(group_id) where x.audience_id = a.id and g.member_id = p_member)
    )
  )
$$;
create function private.visible(p_audience uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.in_audience(p_audience, private.actor())
$$;
create function private.log(p_action text, p_target uuid) returns void language sql security definer set search_path = '' as $$
  insert into public.audit_events(actor_id,action,target_id) values(private.actor(),p_action,p_target)
$$;
create function private.require(p_capability text) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if private.actor() is null or (p_capability is not null and not private.can(p_capability)) then
    raise exception 'You do not have permission for this action.' using errcode = '42501';
  end if;
end
$$;
create function private.before_user_created(event jsonb) returns jsonb language sql stable security definer set search_path = '' as $$
  select case when exists (
    select 1 from public.invitations i
    where i.email = lower(btrim(event->'user'->>'email'))
      and i.redeemed_at is null and i.revoked_at is null and i.expires_at > now()
  ) then '{}'::jsonb
  else jsonb_build_object('error',jsonb_build_object('http_code',403,'message','An active chapter invitation is required.')) end
$$;
create function public.my_account() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',m.id, 'display_name',m.display_name,
    'privileged',exists(select 1 from public.member_roles r join public.role_capabilities c using(role_id) where r.member_id=m.id),
    'officer',private.can('officer'), 'admin',private.can('admin'),
    'role',coalesce((select rr.label from public.member_roles r join public.roles rr on rr.id=r.role_id
      where r.member_id=m.id order by case r.role_id when 'admin' then 0 when 'member' then 2 else 1 end limit 1),'Member'))
  from public.members m where m.id=private.raw_member()
$$;

create function public.chapter_redeem(p_token text, p_name text) returns void language plpgsql security definer set search_path = '' as $$
declare invite public.invitations; member_id uuid;
begin
  if auth.uid() is null or length(coalesce(p_token, '')) <> 64 then raise exception 'Invalid invitation.'; end if;
  select * into invite from public.invitations i where i.token_hash = extensions.digest(p_token,'sha256') for update;
  if invite.id is null or invite.redeemed_at is not null or invite.revoked_at is not null or invite.expires_at <= clock_timestamp()
    or not exists (
      select 1 from auth.users u join auth.identities i on i.user_id=u.id
      where u.id=auth.uid() and u.email_confirmed_at is not null and lower(u.email)=invite.email
        and i.provider in ('google','azure') and lower(i.identity_data->>'email')=invite.email
        and i.identity_data->>'email_verified'='true'
    ) then
    raise exception 'Use a valid invitation and sign in with the verified address it was sent to.';
  end if;
  if exists(select 1 from public.members where auth_user_id=auth.uid()) then raise exception 'This account is already registered.'; end if;
  insert into public.members(auth_user_id,display_name) values(auth.uid(),btrim(p_name)) returning id into member_id;
  insert into public.member_contacts values(member_id,invite.email,false);
  insert into public.member_roles values(member_id,invite.role_id);
  update public.invitations set redeemed_at=clock_timestamp() where id=invite.id;
  insert into public.audit_events(actor_id,action,target_id) values(member_id,'invitation.redeemed',invite.id);
end
$$;
create function public.chapter_invite(p_email text, p_role text) returns text language plpgsql security definer set search_path = '' as $$
declare token text := encode(extensions.gen_random_bytes(32),'hex'); invite_id uuid;
begin
  perform private.require('admin');
  if length(p_email) > 254 or p_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'Enter a valid email address.'; end if;
  perform pg_advisory_xact_lock(79328611);
  update public.invitations set revoked_at=now() where email=lower(p_email) and revoked_at is null and redeemed_at is null;
  insert into public.invitations(email,token_hash,role_id,expires_at,created_by)
    values(lower(p_email),extensions.digest(token,'sha256'),p_role,now()+interval '7 days',private.actor()) returning id into invite_id;
  perform private.log('invitation.created',invite_id);
  return token;
end
$$;
create function public.chapter_revoke_invite(p_invite uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require('admin');
  update public.invitations set revoked_at=now() where id=p_invite and redeemed_at is null and revoked_at is null;
  if found then perform private.log('invitation.revoked',p_invite); end if;
end
$$;
create function public.chapter_member_access(p_member uuid, p_status text, p_role text) returns void language plpgsql security definer set search_path = '' as $$
declare administrator uuid;
begin
  perform private.require('admin');
  perform pg_advisory_xact_lock(79328611);
  perform private.require('admin');
  administrator := private.actor();
  if not exists(select 1 from public.members where id=p_member) then raise exception 'Member not found.'; end if;
  update public.members set status=p_status where id=p_member;
  delete from public.member_roles where member_id=p_member;
  insert into public.member_roles values(p_member,p_role);
  if not exists(select 1 from public.members m join public.member_roles r on r.member_id=m.id where m.status='active' and r.role_id='admin') then
    raise exception 'Keep at least one active administrator.';
  end if;
  insert into public.audit_events(actor_id,action,target_id) values(administrator,'member.access_changed',p_member);
end
$$;
create function public.chapter_profile(p_name text, p_listed boolean, p_share_email boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require(null);
  update public.members set display_name=btrim(p_name),listed=p_listed where id=private.actor();
  update public.member_contacts set share_email=p_share_email where member_id=private.actor();
end
$$;
create function public.chapter_audience(p_name text, p_members uuid[]) returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  perform private.require('officer');
  if length(btrim(p_name)) not between 1 and 100 or coalesce(cardinality(p_members),0)=0 then raise exception 'Enter a name and select at least one member.'; end if;
  insert into public.audiences(name) values(btrim(p_name)) returning id into new_id;
  insert into public.audience_members select new_id, unnest(p_members) on conflict do nothing;
  perform private.log('audience.created',new_id);
  return new_id;
end
$$;

do $$
declare t text;
begin
  foreach t in array array['members','member_contacts','roles','role_capabilities','member_roles','invitations','groups','group_members','audiences','audience_roles','audience_groups','audience_members','chapter_settings','audit_events'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
  end loop;
end
$$;
grant select (id,status,display_name,listed) on public.members to authenticated;
grant select on public.member_contacts, public.roles, public.member_roles, public.audiences, public.chapter_settings, public.audit_events to authenticated;
grant select (id,email,role_id,expires_at,redeemed_at,revoked_at) on public.invitations to authenticated;
create policy directory_select on public.members for select to authenticated using (
  (status='active' and listed and private.actor() is not null) or id=private.actor() or private.can('officer')
);
create policy contact_select on public.member_contacts for select to authenticated using (
  member_id=private.actor() or private.can('admin') or
    (share_email and private.actor() is not null and exists(select 1 from public.members m where m.id=member_id and m.status='active' and m.listed))
);
create policy roles_select on public.roles for select to authenticated using(private.actor() is not null);
create policy grants_select on public.member_roles for select to authenticated using(
  private.actor() is not null and exists(select 1 from public.members m where m.id=member_id)
);
create policy invitations_select on public.invitations for select to authenticated using(private.can('admin'));
create policy audiences_select on public.audiences for select to authenticated using(private.can('officer') or private.visible(id));
create policy settings_select on public.chapter_settings for select to authenticated using(private.actor() is not null);
create policy audit_select on public.audit_events for select to authenticated using(private.can('admin'));

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.actor(),private.can(text),private.visible(uuid) to authenticated;
grant execute on function private.before_user_created(jsonb) to supabase_auth_admin;
revoke execute on function public.my_account(),public.chapter_redeem(text,text),public.chapter_invite(text,text),public.chapter_revoke_invite(uuid),public.chapter_member_access(uuid,text,text),public.chapter_profile(text,boolean,boolean),public.chapter_audience(text,uuid[]) from public, anon;
grant execute on function public.my_account(),public.chapter_redeem(text,text),public.chapter_invite(text,text),public.chapter_revoke_invite(uuid),public.chapter_member_access(uuid,text,text),public.chapter_profile(text,boolean,boolean),public.chapter_audience(text,uuid[]) to authenticated;
commit;

begin;

-- Only the admin listing decrypts new codes. Older invites keep working with their original codes.
alter table public.invitations add column encrypted_code bytea;
create function private.invitation_encryption_key() returns text
language sql stable set search_path = '' as $$
  select encode(extensions.hmac(convert_to('invitation-display','UTF8'),secret,'sha256'),'hex')
  from private.invitation_key
$$;
revoke execute on function private.invitation_encryption_key() from public,anon,authenticated;

create or replace function public.chapter_invite(p_email text,p_role text) returns text
language plpgsql security definer set search_path = '' as $$
declare code text; invite_id uuid; email_address text:=lower(btrim(p_email)); fingerprint bytea;
begin
  perform private.require('admin');
  if email_address is null or length(email_address)>254 or email_address !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Enter a valid email address.';
  end if;
  perform pg_advisory_xact_lock(79328611);
  perform private.require('admin');
  update public.invitations set revoked_at=now() where email=email_address and revoked_at is null and redeemed_at is null;
  loop
    code:=private.invitation_code();
    fingerprint:=private.invitation_digest(email_address,code);
    exit when not exists(select 1 from public.invitations where token_hash=fingerprint);
  end loop;
  insert into public.invitations(email,token_hash,role_id,expires_at,created_by,code_version,encrypted_code)
    values(email_address,fingerprint,p_role,now()+interval '7 days',private.actor(),2,
      extensions.pgp_sym_encrypt(code,private.invitation_encryption_key(),'cipher-algo=aes256'))
    returning id into invite_id;
  perform private.log('invitation.created',invite_id);
  return code;
end
$$;

create function public.chapter_pending_invitations()
returns table(id uuid,email text,role_id text,expires_at timestamptz,code text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require('admin');
  return query
    select i.id,i.email,i.role_id,i.expires_at,
      extensions.pgp_sym_decrypt(i.encrypted_code,private.invitation_encryption_key())
    from public.invitations i
    where i.redeemed_at is null and i.revoked_at is null and i.expires_at>now()
    order by i.expires_at,i.id
    limit 100;
end
$$;

-- Remove personal assignments and settings with membership.
alter table public.member_contacts drop constraint member_contacts_member_id_fkey,
  add foreign key (member_id) references public.members(id) on delete cascade;
alter table public.member_roles drop constraint member_roles_member_id_fkey,
  add foreign key (member_id) references public.members(id) on delete cascade;
alter table public.group_members drop constraint group_members_member_id_fkey,
  add foreign key (member_id) references public.members(id) on delete cascade;
alter table public.audience_members drop constraint audience_members_member_id_fkey,
  add foreign key (member_id) references public.members(id) on delete cascade;
alter table public.event_registrations drop constraint event_registrations_member_id_fkey,
  add foreign key (member_id) references public.members(id) on delete cascade;
alter table public.task_assignments drop constraint task_assignments_member_id_fkey,
  add foreign key (member_id) references public.members(id) on delete cascade;
alter table public.attendance drop constraint attendance_member_id_fkey,
  add foreign key (member_id) references public.members(id) on delete cascade,
  drop constraint attendance_recorded_by_fkey, alter column recorded_by drop not null,
  add foreign key (recorded_by) references public.members(id) on delete set null;
alter table public.duty_schedules drop constraint duty_schedules_member_id_fkey,
  add foreign key (member_id) references public.members(id) on delete cascade;
alter table public.duty_occurrences drop constraint duty_occurrences_schedule_id_fkey,
  add foreign key (schedule_id) references public.duty_schedules(id) on delete cascade;
alter table public.volunteer_entries drop constraint volunteer_entries_member_id_fkey,
  add foreign key (member_id) references public.members(id) on delete cascade,
  drop constraint volunteer_entries_reviewed_by_fkey,
  add foreign key (reviewed_by) references public.members(id) on delete set null;
alter table public.notifications drop constraint notifications_member_id_fkey,
  add foreign key (member_id) references public.members(id) on delete cascade;
alter table public.push_subscriptions drop constraint push_subscriptions_member_id_fkey,
  add foreign key (member_id) references public.members(id) on delete cascade;
alter table public.form_assignments drop constraint form_assignments_member_id_fkey,
  add foreign key (member_id) references public.members(id) on delete cascade;
alter table public.data_views drop constraint data_views_member_id_fkey,
  add foreign key (member_id) references public.members(id) on delete cascade;
alter table public.integration_connections drop constraint integration_connections_member_id_fkey,
  add foreign key (member_id) references public.members(id) on delete cascade;
alter table public.transfer_runs drop constraint transfer_runs_actor_id_fkey,
  add foreign key (actor_id) references public.members(id) on delete cascade;

-- Retain chapter content and history when an author, reviewer or respondent leaves.
alter table public.announcements drop constraint announcements_author_id_fkey,
  alter column author_id drop not null,
  add foreign key (author_id) references public.members(id) on delete set null;
alter table public.tasks drop constraint tasks_created_by_fkey,
  add foreign key (created_by) references public.members(id) on delete set null;
alter table public.invitations drop constraint invitations_created_by_fkey,
  add foreign key (created_by) references public.members(id) on delete set null;
alter table public.audit_events drop constraint audit_events_actor_id_fkey,
  add foreign key (actor_id) references public.members(id) on delete set null;
alter table public.access_requests drop constraint access_requests_reviewed_by_fkey,
  add foreign key (reviewed_by) references public.members(id) on delete set null;
alter table public.data_rows drop constraint data_rows_subject_member_id_fkey,
  add foreign key (subject_member_id) references public.members(id) on delete set null;
alter table public.form_responses drop constraint form_responses_member_id_fkey,
  alter column member_id drop not null,
  add foreign key (member_id) references public.members(id) on delete set null;
alter table public.form_imported_responses drop constraint form_imported_responses_member_id_fkey,
  add foreign key (member_id) references public.members(id) on delete set null;
alter table public.files drop constraint files_uploader_id_fkey,
  alter column uploader_id drop not null,
  add foreign key (uploader_id) references public.members(id) on delete set null;

-- A campaign must stay restricted after removal of its final assignee.
alter table public.form_campaigns add column requires_assignment boolean not null default false;
create or replace function private.campaign_audience(p_campaign uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.form_campaigns c join public.form_versions v on v.id=c.form_version_id
    join public.forms f on f.id=v.form_id where c.id=p_campaign and f.status='active' and c.opens_at<=now()
    and private.visible(c.audience_id)
    and ((not c.requires_assignment and not exists(select 1 from public.form_assignments a where a.campaign_id=c.id))
      or exists(select 1 from public.form_assignments a where a.campaign_id=c.id and a.member_id=private.actor())))
$$;

create or replace function private.file_access(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.actor() is not null and exists(
    select 1 from public.files f where f.id=p_file and f.status='ready' and (
      exists(select 1 from public.announcement_files l join public.announcements a on a.id=l.announcement_id where l.file_id=f.id
        and (private.can('officer') or (a.status='scheduled' and a.publish_at<=now() and private.visible(a.audience_id))))
      or exists(select 1 from public.form_files l where l.file_id=f.id and (
        (f.uploader_id=private.actor() and private.campaign_audience(l.campaign_id))
        or (private.campaign_manager(l.campaign_id) and exists(select 1 from public.form_responses r where r.campaign_id=l.campaign_id
          and r.member_id is not distinct from f.uploader_id and r.status='submitted'
          and exists(select 1 from jsonb_each(r.answers_json) a where a.value=to_jsonb(f.id::text))
        ))
      ))
    )
  )
$$;

create function public.chapter_remove_member(p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare user_id_to_remove uuid;
begin
  perform private.require('admin');
  perform pg_advisory_xact_lock(79328611);
  perform private.require('admin');
  if p_member=private.actor() then raise exception 'You cannot remove your own membership.'; end if;

  select auth_user_id into user_id_to_remove from public.members where id=p_member for update;
  if not found then raise exception 'Member not found.'; end if;

  update public.invitations set revoked_at=now()
    where revoked_at is null and redeemed_at is null and email in (
      select lower(btrim(u.email)) from auth.users u where u.id=user_id_to_remove
      union
      select lower(btrim(c.email)) from public.member_contacts c where c.member_id=p_member
    );
  update public.access_requests set status='denied',reviewed_at=now(),reviewed_by=private.actor()
    where user_id=user_id_to_remove and status='pending';
  update public.form_campaigns set requires_assignment=true
    where id in (select campaign_id from public.form_assignments where member_id=p_member);
  delete from public.form_responses where member_id=p_member and status='draft';
  delete from public.members where id=p_member;

  perform private.log('member.removed',p_member);
end
$$;

revoke execute on function public.chapter_pending_invitations(),public.chapter_remove_member(uuid) from public,anon;
grant execute on function public.chapter_pending_invitations(),public.chapter_remove_member(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;

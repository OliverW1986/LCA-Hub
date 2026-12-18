begin;
create table public.announcements (
  id uuid primary key default gen_random_uuid(), author_id uuid not null references public.members(id),
  audience_id uuid not null references public.audiences(id),
  title text not null check(length(btrim(title)) between 1 and 160), body_doc jsonb not null,
  status text not null default 'scheduled' check(status in ('draft','scheduled','archived')),
  publish_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create index announcements_publication on public.announcements(publish_at desc) where status='scheduled';
create table public.events (
  id uuid primary key default gen_random_uuid(), audience_id uuid not null references public.audiences(id),
  title text not null check(length(btrim(title)) between 1 and 160), location text not null default '',
  description text not null default '', kind text not null default 'Event',
  starts_at timestamptz not null, ends_at timestamptz not null check(ends_at > starts_at),
  capacity integer check(capacity > 0), registration_closes_at timestamptz check(registration_closes_at <= starts_at)
);
create index events_start on public.events(starts_at);
create table public.event_registrations (
  event_id uuid references public.events(id), member_id uuid references public.members(id),
  created_at timestamptz not null default now(), primary key(event_id,member_id)
);
create table public.tasks (
  id uuid primary key default gen_random_uuid(), title text not null check(length(btrim(title)) between 1 and 160),
  description text not null default '', created_by uuid references public.members(id), created_at timestamptz not null default now()
);
create table public.task_assignments (
  task_id uuid references public.tasks(id), member_id uuid references public.members(id),
  due_at timestamptz, completed_at timestamptz, primary key(task_id,member_id)
);
create index assignments_member on public.task_assignments(member_id,due_at);
create table public.attendance (
  event_id uuid references public.events(id), member_id uuid references public.members(id),
  status text not null check(status in ('present','absent','excused')), recorded_by uuid not null references public.members(id),
  recorded_at timestamptz not null default now(), primary key(event_id,member_id)
);
create table public.duty_schedules (
  id uuid primary key default gen_random_uuid(), member_id uuid not null references public.members(id),
  title text not null check(length(btrim(title)) between 1 and 160), next_local timestamp not null,
  interval_days integer not null check(interval_days between 1 and 365), enabled boolean not null default true
);
create table public.duty_occurrences (
  schedule_id uuid references public.duty_schedules(id), occurrence_at timestamptz,
  task_id uuid not null unique references public.tasks(id), primary key(schedule_id,occurrence_at)
);
create table public.volunteer_entries (
  id uuid primary key default gen_random_uuid(), member_id uuid not null references public.members(id),
  activity_date date not null, activity text not null check(length(btrim(activity)) between 1 and 160),
  minutes integer not null check(minutes between 1 and 1440),
  status text not null default 'pending' check(status in ('pending','approved','declined')),
  reviewed_by uuid references public.members(id)
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(), member_id uuid not null references public.members(id),
  title text not null, href text not null, source_key text not null,
  created_at timestamptz not null default now(), read_at timestamptz, unique(member_id,source_key)
);
create index notifications_inbox on public.notifications(member_id,created_at desc);
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(), member_id uuid not null references public.members(id),
  endpoint text not null unique, keys jsonb not null, created_at timestamptz not null default now()
);
create table public.job_queue (
  id bigint generated always as identity primary key, kind text not null, payload jsonb not null,
  idempotency_key text not null unique, due_at timestamptz not null default now(),
  lease_until timestamptz, attempts integer not null default 0,
  finished_at timestamptz, failed_at timestamptz, last_error text
);
create index jobs_due on public.job_queue(due_at) where finished_at is null and failed_at is null;
create table public.job_attempts (
  job_id bigint references public.job_queue(id) on delete cascade, attempt integer,
  completed_at timestamptz not null default now(), error text, primary key(job_id,attempt)
);

create function public.chapter_health() returns boolean language sql set search_path = '' as $$ select true $$;
create function public.chapter_publish(p_title text,p_body jsonb,p_audience uuid,p_publish timestamptz,p_draft boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  perform private.require('officer');
  if p_body->>'type' is distinct from 'doc' or pg_column_size(p_body) > 65536 then raise exception 'Enter a valid announcement body.'; end if;
  insert into public.announcements(author_id,audience_id,title,body_doc,publish_at,status)
    values(private.actor(),p_audience,btrim(p_title),p_body,coalesce(p_publish,now()),case when p_draft then 'draft' else 'scheduled' end)
    returning id into new_id;
  perform private.log('announcement.created',new_id);
  return new_id;
end
$$;
create function public.chapter_edit_announcement(p_id uuid,p_title text,p_body jsonb,p_audience uuid,p_publish timestamptz,p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require('officer');
  if p_body->>'type' is distinct from 'doc' or pg_column_size(p_body) > 65536 then raise exception 'Enter a valid announcement body.'; end if;
  update public.announcements set title=btrim(p_title), body_doc=p_body,audience_id=p_audience,
    publish_at=coalesce(p_publish,publish_at),status=p_status where id=p_id;
  if not found then raise exception 'Announcement not found.'; end if;
  perform private.log('announcement.updated',p_id);
end
$$;
create function public.chapter_event(p_title text,p_location text,p_description text,p_kind text,p_audience uuid,
  p_start timestamptz,p_end timestamptz,p_capacity integer,p_close timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  perform private.require('officer');
  insert into public.events(title,location,description,kind,audience_id,starts_at,ends_at,capacity,registration_closes_at)
    values(btrim(p_title),left(p_location,160),left(p_description,8000),left(p_kind,50),p_audience,p_start,p_end,p_capacity,p_close)
    returning id into new_id;
  perform private.log('event.created',new_id);
  return new_id;
end
$$;
create function public.chapter_registration(p_event uuid,p_register boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare item public.events; person uuid := private.actor();
begin
  perform private.require(null);
  select * into item from public.events where id=p_event for update;
  if item.id is null or not private.visible(item.audience_id) then raise exception 'Event is unavailable.'; end if;
  if item.registration_closes_at is null or item.registration_closes_at <= clock_timestamp() then raise exception 'Registration is closed.'; end if;
  if not p_register then
    delete from public.event_registrations where event_id=p_event and member_id=person;
    return;
  end if;
  if exists(select 1 from public.event_registrations where event_id=p_event and member_id=person) then return; end if;
  if item.capacity is not null and (select count(*) from public.event_registrations where event_id=p_event) >= item.capacity then
    raise exception 'This event is at capacity.';
  end if;
  insert into public.event_registrations(event_id,member_id) values(p_event,person);
end
$$;
create function public.chapter_task(p_title text,p_description text,p_members uuid[],p_due timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  perform private.require('officer');
  if coalesce(cardinality(p_members),0)=0 then raise exception 'Select at least one member.'; end if;
  insert into public.tasks(title,description,created_by) values(btrim(p_title),left(p_description,8000),private.actor()) returning id into new_id;
  insert into public.task_assignments(task_id,member_id,due_at) select new_id, id,p_due
    from public.members where id=any(p_members) and status='active';
  if not found then raise exception 'No active members were selected.'; end if;
  perform private.log('task.created',new_id);
  return new_id;
end
$$;
create function public.chapter_complete_task(p_task uuid,p_complete boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require(null);
  update public.task_assignments set completed_at=case when p_complete then coalesce(completed_at,now()) end
    where task_id=p_task and member_id=private.actor();
  if not found then raise exception 'Task is unavailable.'; end if;
end
$$;
create function public.chapter_attendance(p_event uuid,p_member uuid,p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require('officer');
  if not exists(select 1 from public.events e where e.id=p_event and e.starts_at <= now()
    and private.in_audience(e.audience_id,p_member)) then raise exception 'Attendance is unavailable for this event or member.'; end if;
  insert into public.attendance(event_id,member_id,status,recorded_by) values(p_event,p_member,p_status,private.actor())
    on conflict(event_id,member_id) do update set status=excluded.status,recorded_by=excluded.recorded_by,recorded_at=now();
  perform private.log('attendance.recorded',p_event);
end
$$;
create function public.chapter_volunteer(p_activity text,p_date date,p_minutes integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require(null);
  insert into public.volunteer_entries(member_id,activity,activity_date,minutes) values(private.actor(),btrim(p_activity),p_date,p_minutes);
end
$$;
create function public.chapter_review_volunteer(p_entry uuid,p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require('officer');
  if p_status not in ('approved','declined') then raise exception 'Select a review decision.'; end if;
  update public.volunteer_entries set status=p_status,reviewed_by=private.actor() where id=p_entry and status='pending';
  if not found then raise exception 'This entry was already reviewed or is unavailable.'; end if;
  perform private.log('volunteer.reviewed',p_entry);
end
$$;
create function public.chapter_duty(p_id uuid,p_title text,p_member uuid,p_next timestamp,p_interval integer,p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  perform private.require('officer');
  if p_id is null then
    insert into public.duty_schedules(member_id,title,next_local,interval_days,enabled)
      values(p_member,btrim(p_title),p_next,p_interval,p_enabled) returning id into new_id;
  else
    update public.duty_schedules set member_id=p_member,title=btrim(p_title),next_local=p_next,interval_days=p_interval,enabled=p_enabled
      where id=p_id returning id into new_id;
  end if;
  if new_id is null then raise exception 'Schedule is unavailable.'; end if;
  perform private.log('duty.schedule_saved',new_id);
end
$$;
create function public.chapter_read_notifications() returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require(null);
  update public.notifications set read_at=now() where member_id=private.actor() and read_at is null;
end
$$;
create function public.chapter_push(p_endpoint text,p_keys jsonb,p_enabled boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require(null);
  if not p_enabled then
    delete from public.push_subscriptions where endpoint=p_endpoint and member_id=private.actor();
    return;
  end if;
  if length(p_endpoint)>2048 or p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/' or
    coalesce(p_keys->>'p256dh','') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(p_keys->>'auth','') !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'This push subscription is invalid or unsupported.';
  end if;
  insert into public.push_subscriptions(member_id,endpoint,keys) values(private.actor(),p_endpoint,p_keys)
    on conflict(endpoint) do update set member_id=excluded.member_id,keys=excluded.keys;
end
$$;
do $$
declare t text; f regprocedure;
begin
  foreach t in array array['announcements','events','event_registrations','tasks','task_assignments','attendance','duty_schedules','duty_occurrences','volunteer_entries','notifications','push_subscriptions','job_queue','job_attempts'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
  end loop;
  for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname like 'chapter\_%' escape '\' loop
    execute format('revoke execute on function %s from public, anon',f);
    execute format('grant execute on function %s to authenticated',f);
  end loop;
end
$$;
grant execute on function public.chapter_health() to anon;
grant select on public.announcements,public.events,public.event_registrations,public.tasks,public.task_assignments,public.attendance,public.duty_schedules,public.volunteer_entries,public.notifications to authenticated;
create policy announcements_select on public.announcements for select to authenticated using(private.can('officer') or (status='scheduled' and publish_at<=now() and private.visible(audience_id)));
create policy events_select on public.events for select to authenticated using(private.visible(audience_id) or private.can('officer'));
create policy registration_select on public.event_registrations for select to authenticated using(private.can('officer') or (member_id=private.actor() and exists(select 1 from public.events e where e.id=event_id)));
create policy tasks_select on public.tasks for select to authenticated using(private.can('officer') or exists(select 1 from public.task_assignments a where a.task_id=id and a.member_id=private.actor()));
create policy assignments_select on public.task_assignments for select to authenticated using(member_id=private.actor() or private.can('officer'));
create policy attendance_select on public.attendance for select to authenticated using(member_id=private.actor() or private.can('officer'));
create policy schedules_select on public.duty_schedules for select to authenticated using(private.can('officer'));
create policy volunteer_select on public.volunteer_entries for select to authenticated using(member_id=private.actor() or private.can('officer'));
create policy notifications_select on public.notifications for select to authenticated using(member_id=private.actor());
commit;

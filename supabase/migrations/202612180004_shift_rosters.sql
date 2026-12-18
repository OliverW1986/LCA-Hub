begin;

create table public.shift_schedules (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  roles jsonb not null,
  starts time not null,
  ends time not null,
  next_day boolean not null,
  show_home boolean not null default false,
  reminder_time time,
  reminder_text text not null check (length(btrim(reminder_text)) between 1 and 240),
  version integer not null default 0,
  owner_id uuid references public.members on delete set null,
  shared boolean not null default true,
  check (reminder_time is null or next_day or reminder_time < ends),
  check (case when next_day then ends <= starts else ends > starts end)
);
create table public.shift_days (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.shift_schedules on delete cascade,
  day date not null,
  status text not null check (status in ('draft','published','not_needed')),
  required jsonb not null,
  unique (schedule_id,day)
);
create table public.shift_assignments (
  shift_id uuid not null references public.shift_days on delete cascade,
  role_index integer not null check (role_index between 0 and 7),
  member_id uuid not null references public.members on delete cascade,
  primary key (shift_id,role_index,member_id)
);
create index shift_assignments_member on public.shift_assignments(member_id);

insert into public.shift_schedules(name,roles,starts,ends,next_day,show_home,reminder_time,reminder_text)
values ('Sober Shifts','[{"label":"Driver","required":1},{"label":"Monitor","required":1},{"label":"Officer","required":1}]',
  '17:00','17:00',true,true,'09:00','You have a {schedule} shift today as {roles}. Your shift starts at {start} Central.');

alter table public.shift_schedules enable row level security;
alter table public.shift_days enable row level security;
alter table public.shift_assignments enable row level security;
revoke all on public.shift_schedules,public.shift_days,public.shift_assignments from public,anon,authenticated;
grant select on public.shift_schedules,public.shift_days,public.shift_assignments to authenticated;
create policy shift_schedules_officer on public.shift_schedules for select to authenticated using(private.can('officer'));
create policy shift_days_officer on public.shift_days for select to authenticated using(private.can('officer'));
create policy shift_assignments_officer on public.shift_assignments for select to authenticated using(private.can('officer'));

create function public.chapter_save_shift_schedule(p_id uuid,p_version integer,p_settings jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare target uuid; role_count integer;
begin
  perform private.require('officer');
  role_count := jsonb_array_length(p_settings->'roles');
  if role_count is null or role_count not between 1 and 8 or exists (
    select 1 from jsonb_array_elements(p_settings->'roles') r
    where length(btrim(r->>'label')) not between 1 and 40
      or coalesce(r->>'label','') = '' or coalesce(r->>'required','') !~ '^([0-9]|10)$'
  ) or (select count(distinct lower(btrim(r->>'label'))) from jsonb_array_elements(p_settings->'roles') r) <> role_count then
    raise exception 'Enter one to eight distinct role names and headcounts from 0 to 10.';
  end if;
  if p_id is null then
    insert into public.shift_schedules(name,roles,starts,ends,next_day,show_home,reminder_time,reminder_text,owner_id,shared)
    values (btrim(p_settings->>'name'),p_settings->'roles',(p_settings->>'starts')::time,(p_settings->>'ends')::time,
      (p_settings->>'nextDay')::boolean,(p_settings->>'showHome')::boolean,(p_settings->>'reminderTime')::time,p_settings->>'reminderText',private.actor(),coalesce((p_settings->>'shared')::boolean,true))
    returning id into target;
  else
    update public.shift_schedules
    set name=btrim(p_settings->>'name'),roles=p_settings->'roles',starts=(p_settings->>'starts')::time,ends=(p_settings->>'ends')::time,
      next_day=(p_settings->>'nextDay')::boolean,show_home=(p_settings->>'showHome')::boolean,
      reminder_time=(p_settings->>'reminderTime')::time,reminder_text=p_settings->>'reminderText',version=version+1,
      owner_id=coalesce(owner_id,private.actor()),shared=coalesce((p_settings->>'shared')::boolean,true)
    where id=p_id and version=p_version and (shared or owner_id=private.actor() or private.can('admin'))
      and (coalesce((p_settings->>'shared')::boolean,true) or owner_id is null or owner_id=private.actor() or private.can('admin')) returning id into target;
    if target is null then raise exception 'The schedule changed. Reload it and try again.' using errcode='40001'; end if;
    if exists(
      select 1 from public.shift_days d cross join lateral jsonb_array_elements(d.required) with ordinality r(value,position)
      where d.schedule_id=target and r.position>role_count and r.value<>'null'::jsonb
    ) or exists (
      select 1 from public.shift_assignments a join public.shift_days d on d.id=a.shift_id
      where d.schedule_id=target and a.role_index>=role_count
    ) then
      raise exception 'Remove assignments and headcount overrides before removing a role.';
    end if;
  end if;
  perform private.log('shift.schedule_saved',target);
  return target;
end
$$;

create function public.chapter_save_shift_days(p_schedule uuid,p_version integer,p_days jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  schedule public.shift_schedules;
  row_data jsonb;
  target_shift uuid;
  role_count integer;
begin
  perform private.require('officer');
  if coalesce(jsonb_array_length(p_days),0) not between 1 and 370 or
     (select count(distinct (d->>'day')::date) from jsonb_array_elements(p_days) d) <> jsonb_array_length(p_days) then
    raise exception 'Choose up to 370 distinct dates.';
  end if;
  update public.shift_schedules set version=version+1 where id=p_schedule and version=p_version and (shared or owner_id=private.actor() or private.can('admin')) returning * into schedule;
  if not found then raise exception 'The roster changed. Reload it and try again.' using errcode='40001'; end if;
  role_count := jsonb_array_length(schedule.roles);
  for row_data in select value from jsonb_array_elements(p_days) loop
    if coalesce(jsonb_array_length(row_data->'required'),-1) <> role_count or
       coalesce(jsonb_array_length(row_data->'members'),-1) <> role_count or exists (
         select 1 from jsonb_array_elements(row_data->'required') r(value)
         where r.value <> 'null'::jsonb and (jsonb_typeof(r.value) <> 'number' or r.value::text !~ '^([0-9]|10)$')
       ) then raise exception 'Invalid role or required headcount.'; end if;

    insert into public.shift_days(schedule_id,day,status,required)
    values (p_schedule,(row_data->>'day')::date,row_data->>'status',row_data->'required')
    on conflict (schedule_id,day) do update set status=excluded.status,required=excluded.required
    returning id into target_shift;
    delete from public.shift_assignments a where a.shift_id=target_shift;
    if row_data->>'status' <> 'not_needed' then
      if exists (
        select 1 from jsonb_array_elements(row_data->'members') role
        cross join lateral jsonb_array_elements_text(role) as assignee(member_id)
        where not exists (select 1 from public.members m where m.id=assignee.member_id::uuid and m.status='active')
      ) then raise exception 'Only active members can be assigned.'; end if;
      insert into public.shift_assignments(shift_id,role_index,member_id)
      select distinct target_shift,(role.ordinality-1)::integer,assignee.member_id::uuid
      from jsonb_array_elements(row_data->'members') with ordinality role(members,ordinality)
      cross join lateral jsonb_array_elements_text(role.members) as assignee(member_id);
    end if;
  end loop;
  perform private.log('shift.roster_saved',p_schedule);
  return schedule.version;
end
$$;

create function public.chapter_shift_picker()
returns table(id uuid,display_name text,has_phone boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require('officer');
  return query select m.id,m.display_name,p.phone is not null from public.members m
    left join public.member_phones p on p.member_id=m.id where m.status='active' order by m.display_name,m.id;
end
$$;

create view private.published_shifts as
select d.id,d.day,d.schedule_id,s.name,s.roles,s.show_home,s.reminder_text,
  (d.day+s.starts) at time zone 'America/Chicago' as starts_at,
  (d.day+s.ends+case when s.next_day then interval '1 day' else interval '0' end) at time zone 'America/Chicago' as ends_at,
  (d.day+s.reminder_time) at time zone 'America/Chicago' as remind_at
from public.shift_days d join public.shift_schedules s on s.id=d.schedule_id
where d.status='published';

create function public.chapter_shift_conflicts(p_schedule uuid,p_first date,p_last date)
returns table(day date,member_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require('officer');
  if p_last-p_first not between 0 and 370 then raise exception 'Choose up to one year of dates.'; end if;
  return query
  with dates as (
    select p_first+offsets.days shift_day from generate_series(0,p_last-p_first) offsets(days)
  ), windows as (
    select d.shift_day,(d.shift_day+s.starts) at time zone 'America/Chicago' as starts_at,
      (d.shift_day+s.ends+case when s.next_day then interval '1 day' else interval '0' end) at time zone 'America/Chicago' as ends_at
    from dates d join public.shift_schedules s on s.id=p_schedule
  )
  select distinct w.shift_day,a.member_id from windows w
  join private.published_shifts s on s.schedule_id<>p_schedule and s.day between w.shift_day-1 and w.shift_day+1
    and s.starts_at<w.ends_at and w.starts_at<s.ends_at
  join public.shift_assignments a on a.shift_id=s.id;
end
$$;

create function public.chapter_home_shifts()
returns table(id uuid,name text,starts_at timestamptz,ends_at timestamptz,contacts jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require(null);
  return query
  with next_shifts as (
    select distinct on (s.schedule_id) s.id from private.published_shifts s
    where s.show_home and s.starts_at>now() order by s.schedule_id,s.starts_at
  )
  select s.id,s.name,s.starts_at,s.ends_at,
    case when s.starts_at<=now() then coalesce((
      select jsonb_agg(jsonb_build_object('role',s.roles->a.role_index->>'label','name',m.display_name,'phone',p.phone)
        order by a.role_index,m.display_name,m.id)
      from public.shift_assignments a join public.members m on m.id=a.member_id and m.status='active'
      left join public.member_phones p on p.member_id=m.id where a.shift_id=s.id
    ),'[]'::jsonb) else null end
  from private.published_shifts s
  where s.show_home and ((s.starts_at<=now() and now()<s.ends_at) or s.id in(select n.id from next_shifts n))
  order by s.starts_at,s.name;
end
$$;

create function public.chapter_my_shifts()
returns table(id uuid,name text,starts_at timestamptz,ends_at timestamptz,roles text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require(null);
  return query select s.id,s.name,s.starts_at,s.ends_at,array_agg(s.roles->a.role_index->>'label' order by a.role_index)
  from private.published_shifts s join public.shift_assignments a on a.shift_id=s.id
  where a.member_id=private.actor() and s.ends_at>now()
  group by s.id,s.name,s.starts_at,s.ends_at order by s.starts_at limit 100;
end
$$;

create function private.worker_shift_tick() returns void
language sql security definer set search_path = '' as $$
  with due as (
    select s.id,s.name,s.starts_at,s.reminder_text,a.member_id,
      string_agg(s.roles->a.role_index->>'label',', ' order by a.role_index) role_names
    from private.published_shifts s join public.shift_assignments a on a.shift_id=s.id
    join public.members m on m.id=a.member_id and m.status='active'
    where s.remind_at<=now() and now()<s.ends_at and s.day=(now() at time zone 'America/Chicago')::date
    group by s.id,s.name,s.starts_at,s.reminder_text,a.member_id
  ), inserted as (
    insert into public.notifications(member_id,title,href,source_key)
    select member_id,replace(replace(replace(reminder_text,'{schedule}',name),'{roles}',role_names),
      '{start}',to_char(starts_at at time zone 'America/Chicago','FMHH12:MI AM')),
      '/shifts#'||id,'shift:'||id from due
    on conflict(member_id,source_key) do update set title=excluded.title
      where public.notifications.title is distinct from excluded.title returning id,member_id
  )
  insert into public.job_queue(kind,payload,idempotency_key)
  select 'push',jsonb_build_object('subscription',p.id,'notification',n.id),'push:'||n.id||':'||p.id
  from inserted n join public.push_subscriptions p on p.member_id=n.member_id
  on conflict(idempotency_key) do nothing;
$$;

drop function private.worker_claim(integer);
create function private.worker_claim(p_limit integer)
returns table(id bigint, attempt integer, endpoint text, keys jsonb, shift_reminder boolean) language sql security definer set search_path = '' as $$
  with available as (
    select j.id from public.job_queue j where j.kind='push' and j.finished_at is null and j.failed_at is null
      and j.due_at<=now() and (j.lease_until is null or j.lease_until<=now()) and j.attempts<5
    order by j.id limit least(greatest(p_limit,1),25) for update skip locked
  ), leased as (
    update public.job_queue j set lease_until=now()+interval '3 minutes',attempts=j.attempts+1
      where j.id in(select a.id from available a) returning j.id,j.attempts,j.payload
  )
  select l.id,l.attempts,s.endpoint,s.keys,coalesce(n.source_key like 'shift:%',false) from leased l
    left join public.notifications n on n.id::text=l.payload->>'notification'
    left join public.members m on m.id=n.member_id and m.status='active'
    left join public.push_subscriptions s on s.id::text=l.payload->>'subscription' and s.member_id=m.id
      and (n.source_key not like 'shift:%' or exists (
        select 1 from private.published_shifts sh join public.shift_assignments a on a.shift_id=sh.id
        where n.source_key='shift:'||sh.id and a.member_id=m.id
          and sh.remind_at<=now() and now()<sh.ends_at
      ))
$$;

revoke execute on function public.chapter_save_shift_schedule(uuid,integer,jsonb),public.chapter_save_shift_days(uuid,integer,jsonb),
  public.chapter_shift_picker(),public.chapter_shift_conflicts(uuid,date,date),public.chapter_home_shifts(),public.chapter_my_shifts() from public,anon;
grant execute on function public.chapter_save_shift_schedule(uuid,integer,jsonb),public.chapter_save_shift_days(uuid,integer,jsonb),
  public.chapter_shift_picker(),public.chapter_shift_conflicts(uuid,date,date),public.chapter_home_shifts(),public.chapter_my_shifts() to authenticated;
revoke all on private.published_shifts from public,anon,authenticated;
revoke execute on function private.worker_shift_tick(),private.worker_claim(integer) from public,anon,authenticated;
grant execute on function private.worker_shift_tick(),private.worker_claim(integer) to chapter_worker;
notify pgrst,'reload schema';
commit;

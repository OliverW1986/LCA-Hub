begin;
create table public.workspaces(
  id uuid primary key default gen_random_uuid(),owner_role_id text not null references public.roles(id),
  name text not null check(length(btrim(name)) between 1 and 120),layout_json jsonb not null
);
create table public.automation_rules(
  id uuid primary key default gen_random_uuid(),owner_role_id text not null references public.roles(id),
  label text not null check(length(btrim(label)) between 1 and 120),kind text not null check(kind in ('task_due','event_start','form_due')),
  lead_minutes integer not null check(lead_minutes between 5 and 10080),enabled boolean not null default true
);
insert into public.automation_rules(owner_role_id,label,kind,lead_minutes) values('officer','Tasks due tomorrow','task_due',1440);
create table public.integration_connections (
  member_id uuid primary key references public.members(id),provider text not null default 'google',connected_at timestamptz not null default now()
);
create table public.transfer_runs (
  id uuid primary key default gen_random_uuid(),actor_id uuid not null references public.members(id),
  kind text not null check(kind in ('sheet_import','form_import','sheet_export','form_export')),
  source_id text not null,status text not null default 'staged' check(status in ('staged','completed','failed')),
  payload jsonb not null, result jsonb, created_at timestamptz not null default now()
);
create table public.external_record_links(
  provider text not null,kind text not null,source_id text not null,external_id text not null,internal_id uuid not null,
  primary key(provider,kind,source_id,external_id)
);

create function public.chapter_workspace(p_id uuid,p_title text,p_widgets text[],p_role text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  perform private.require('officer');
  if not private.owns_role(p_role) or not exists(select 1 from public.role_capabilities where role_id=p_role and capability='officer') or not p_widgets <@ array['events','tasks','forms','volunteer','tables']::text[] then
    raise exception 'Choose a workspace and valid widgets.';
  end if;
  if p_id is null then
    insert into public.workspaces(owner_role_id,name,layout_json) values(p_role,btrim(p_title),to_jsonb(p_widgets)) returning id into target;
  else
    update public.workspaces set name=btrim(p_title),layout_json=to_jsonb(p_widgets),owner_role_id=p_role
      where id=p_id and private.owns_role(owner_role_id) returning id into target;
  end if;
  if target is null then raise exception 'Workspace is unavailable.'; end if;
  perform private.log('workspace.saved',target);
  return target;
end
$$;
create function public.chapter_automation(p_id uuid,p_label text,p_kind text,p_lead integer,p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  perform private.require('officer');
  if p_id is null then
    insert into public.automation_rules(owner_role_id,label,kind,lead_minutes,enabled)
      values('officer',btrim(p_label),p_kind,p_lead,p_enabled) returning id into target;
  else
    update public.automation_rules set label=btrim(p_label),kind=p_kind,lead_minutes=p_lead,enabled=p_enabled
      where id=p_id and private.owns_role(owner_role_id) returning id into target;
  end if;
  if target is null then raise exception 'Reminder is unavailable.'; end if;
  perform private.log('automation.saved',target);
end
$$;

create function private.worker_tick() returns void language plpgsql security definer set search_path = '' as $$
declare duty public.duty_schedules; occurrence timestamptz; task uuid;
begin
  if not pg_try_advisory_xact_lock(79328613) then return; end if;
  for duty in select s.* from public.duty_schedules s join public.members m on m.id=s.member_id
    where s.enabled and m.status='active' and s.next_local at time zone 'America/Chicago'<=now()+interval '7 days'
    order by s.next_local limit 200 for update of s skip locked
  loop
    occurrence:=duty.next_local at time zone 'America/Chicago';
    if occurrence>=now()-interval '1 day' and not exists(
      select 1 from public.duty_occurrences where schedule_id=duty.id and occurrence_at=occurrence
    ) then
      insert into public.tasks(title,description) values(duty.title,'Recurring house duty') returning id into task;
      insert into public.task_assignments(task_id,member_id,due_at) values(task,duty.member_id,occurrence);
      insert into public.duty_occurrences values(duty.id,occurrence,task);
    end if;
    update public.duty_schedules set next_local=duty.next_local+(duty.interval_days*interval '1 day') where id=duty.id;
  end loop;
  with published as (
    select m.id member_id,a.title,'/announcements/'||a.id href,'announcement:'||a.id source_key
    from public.announcements a cross join public.members m
    where a.status='scheduled' and a.publish_at<=now() and a.publish_at>=now()-interval '7 days'
      and m.status='active' and m.created_at<=a.publish_at and private.in_audience(a.audience_id,m.id)
    union all
    select m.id,t.title,'/tasks','task:'||t.id||':'||r.id
    from public.automation_rules r cross join public.task_assignments a
      join public.tasks t on t.id=a.task_id join public.members m on m.id=a.member_id
    where r.enabled and r.kind='task_due' and a.completed_at is null and m.status='active'
      and a.due_at between now() and now()+r.lead_minutes*interval '1 minute'
    union all
    select m.id,e.title,'/calendar#'||e.id,'event:'||e.id||':'||r.id
    from public.automation_rules r cross join public.event_registrations a
      join public.events e on e.id=a.event_id join public.members m on m.id=a.member_id
    where r.enabled and r.kind='event_start' and m.status='active' and private.in_audience(e.audience_id,m.id)
      and e.starts_at between now() and now()+r.lead_minutes*interval '1 minute'
    union all
    select m.id,c.title,'/forms/'||c.id,'form:'||c.id||':'||r.id
    from public.automation_rules r cross join public.form_assignments a
      join public.form_campaigns c on c.id=a.campaign_id join public.members m on m.id=a.member_id
      join public.form_versions v on v.id=c.form_version_id join public.forms f on f.id=v.form_id
    where r.enabled and r.kind='form_due' and m.status='active' and private.in_audience(c.audience_id,m.id)
      and f.status='active' and c.opens_at<=now() and c.due_at between now() and now()+r.lead_minutes*interval '1 minute'
      and not exists(select 1 from public.form_responses x where x.campaign_id=c.id and x.member_id=m.id and x.status='submitted')
  ), inserted as (
    insert into public.notifications(member_id,title,href,source_key) select member_id,title,href,source_key from published
      on conflict(member_id,source_key) do nothing returning id,member_id
  )
  insert into public.job_queue(kind,payload,idempotency_key)
    select 'push',jsonb_build_object('subscription',s.id,'notification',n.id),'push:'||n.id||':'||s.id
    from inserted n join public.push_subscriptions s on s.member_id=n.member_id
    on conflict(idempotency_key) do nothing;
  update public.job_queue set failed_at=now(),last_error='Lease expired after final attempt'
    where finished_at is null and failed_at is null and lease_until<=now() and attempts>=5;
  delete from public.job_queue where coalesce(finished_at,failed_at)<now()-interval '30 days';
  delete from public.transfer_runs where status='staged' and created_at<now()-interval '1 day';
end
$$;
create function private.worker_claim(p_limit integer)
returns table(id bigint, attempt integer, endpoint text, keys jsonb) language sql security definer set search_path = '' as $$
  with available as (
    select j.id from public.job_queue j where j.kind='push' and j.finished_at is null and j.failed_at is null
      and j.due_at<=now() and (j.lease_until is null or j.lease_until<=now()) and j.attempts<5
    order by j.id limit least(greatest(p_limit,1),25) for update skip locked
  ), leased as (
    update public.job_queue j set lease_until=now()+interval '3 minutes',attempts=j.attempts+1
      where j.id in(select a.id from available a) returning j.id,j.attempts,j.payload
  )
  select l.id,l.attempts,s.endpoint,s.keys from leased l
    left join public.notifications n on n.id::text=l.payload->>'notification'
    left join public.members m on m.id=n.member_id and m.status='active'
    left join public.push_subscriptions s on s.id::text=l.payload->>'subscription' and s.member_id=m.id
$$;
create function private.worker_finish(p_job bigint,p_attempt integer,p_error text,p_gone boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare j public.job_queue;
begin
  select * into j from public.job_queue where id=p_job and attempts=p_attempt
    and finished_at is null and failed_at is null and lease_until>now() for update;
  if not found then return; end if;
  insert into public.job_attempts(job_id,attempt,error) values(p_job,p_attempt,left(p_error,200));
  if p_gone then delete from public.push_subscriptions where id::text=j.payload->>'subscription' and created_at<=j.due_at; end if;
  update public.job_queue set lease_until=null,last_error=left(p_error,200),
    finished_at=case when p_error is null or p_gone then now() end,
    failed_at=case when p_error is not null and not p_gone and p_attempt>=5 then now() end,
    due_at=case when p_error is not null and not p_gone then now()+power(2,p_attempt)*interval '1 minute' else due_at end
    where id=p_job;
end
$$;

do $$
declare t text;
begin
  if not exists(select 1 from pg_roles where rolname='chapter_worker') then create role chapter_worker login; end if;
  foreach t in array array['workspaces','automation_rules','integration_connections','transfer_runs','external_record_links'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
  end loop;
end
$$;
grant usage on schema private to chapter_worker;
revoke execute on function private.worker_tick(),private.worker_claim(integer),private.worker_finish(bigint,integer,text,boolean) from public,anon,authenticated;
grant execute on function private.worker_tick(),private.worker_claim(integer),private.worker_finish(bigint,integer,text,boolean) to chapter_worker;
revoke execute on function public.chapter_workspace(uuid,text,text[],text),public.chapter_automation(uuid,text,text,integer,boolean) from public,anon;
grant execute on function public.chapter_workspace(uuid,text,text[],text),public.chapter_automation(uuid,text,text,integer,boolean) to authenticated;
grant select on public.workspaces,public.automation_rules,public.transfer_runs to authenticated;
create policy workspace_select on public.workspaces for select to authenticated using(private.owns_role(owner_role_id));
create policy automation_select on public.automation_rules for select to authenticated using(private.owns_role(owner_role_id));
create policy transfers_select on public.transfer_runs for select to authenticated using(private.can('officer') and actor_id=private.actor());
commit;

begin;
create table public.forms (
  id uuid primary key default gen_random_uuid(), owner_role_id text not null references public.roles(id),
  title text not null check(length(btrim(title)) between 1 and 160),
  status text not null default 'active' check(status in ('active','archived'))
);
create table public.form_versions (
  id uuid primary key default gen_random_uuid(), form_id uuid not null references public.forms(id),
  version integer not null check(version>0), schema_json jsonb not null, created_at timestamptz not null default now(), unique(form_id,version)
);
create table public.form_templates (
  id uuid primary key default gen_random_uuid(), owner_role_id text not null references public.roles(id),
  title text not null check(length(btrim(title)) between 1 and 160), schema_json jsonb not null
);
create table public.form_campaigns (
  id uuid primary key default gen_random_uuid(), form_version_id uuid not null references public.form_versions(id),
  audience_id uuid not null references public.audiences(id), opens_at timestamptz not null,
  due_at timestamptz check(due_at>opens_at), title text not null check(length(btrim(title)) between 1 and 160)
);
create index campaigns_due on public.form_campaigns(due_at);
create index campaigns_version on public.form_campaigns(form_version_id);
create table public.form_assignments (
  campaign_id uuid references public.form_campaigns(id), member_id uuid references public.members(id), primary key(campaign_id,member_id)
);
create index form_assignments_member on public.form_assignments(member_id);
create table public.form_responses (
  id uuid primary key default gen_random_uuid(), campaign_id uuid not null references public.form_campaigns(id),
  member_id uuid not null references public.members(id), form_version_id uuid not null references public.form_versions(id),
  status text not null default 'draft' check(status in ('draft','submitted')), answers_json jsonb not null,
  submitted_at timestamptz, updated_at timestamptz not null default now(), unique(campaign_id,member_id)
);
create table public.form_imported_responses (
  id uuid primary key default gen_random_uuid(), form_version_id uuid not null references public.form_versions(id),
  member_id uuid references public.members(id), source_form_id text not null, source_response_id text not null,
  answers_json jsonb not null, submitted_at timestamptz, unique(source_form_id,source_response_id)
);
create table public.announcement_forms (
  announcement_id uuid references public.announcements(id), campaign_id uuid references public.form_campaigns(id), primary key(announcement_id,campaign_id)
);
create table public.files (
  id uuid primary key default gen_random_uuid(), bucket text not null default 'chapter-private', object_key text not null unique,
  uploader_id uuid not null references public.members(id), filename text not null, mime_type text not null,
  size_bytes bigint not null check(size_bytes between 1 and 10485760),
  status text not null default 'pending' check(status in ('pending','ready')), created_at timestamptz not null default now()
);
create table public.announcement_files (
  file_id uuid primary key references public.files(id) on delete cascade, announcement_id uuid not null references public.announcements(id)
);
create table public.form_files (
  file_id uuid primary key references public.files(id) on delete cascade, campaign_id uuid not null references public.form_campaigns(id)
);

create function private.owns_role(p_role text) returns boolean language sql stable security definer set search_path = '' as $$
  select private.can('admin') or (private.can('officer') and exists(
    select 1 from public.member_roles where role_id=p_role and member_id=private.actor()
  ))
$$;
create function private.form_manager(p_version uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.form_versions v join public.forms f on v.form_id=f.id
    where v.id=p_version and private.owns_role(f.owner_role_id))
$$;
create function private.campaign_audience(p_campaign uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.form_campaigns c join public.form_versions v on v.id=c.form_version_id
    join public.forms f on f.id=v.form_id where c.id=p_campaign and f.status='active' and c.opens_at<=now()
    and private.visible(c.audience_id)
    and (not exists(select 1 from public.form_assignments a where a.campaign_id=c.id)
      or exists(select 1 from public.form_assignments a where a.campaign_id=c.id and a.member_id=private.actor())))
$$;
create function private.campaign_manager(p_campaign uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.form_campaigns where id=p_campaign and private.form_manager(form_version_id))
$$;
create function private.file_access(p_file uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.actor() is not null and exists(
    select 1 from public.files f where f.id=p_file and f.status='ready' and (
      exists(select 1 from public.announcement_files l join public.announcements a on a.id=l.announcement_id where l.file_id=f.id
        and (private.can('officer') or (a.status='scheduled' and a.publish_at<=now() and private.visible(a.audience_id))))
      or exists(select 1 from public.form_files l where l.file_id=f.id and (
        (f.uploader_id=private.actor() and private.campaign_audience(l.campaign_id))
        or (private.campaign_manager(l.campaign_id) and exists(select 1 from public.form_responses r where r.campaign_id=l.campaign_id
          and r.member_id=f.uploader_id and r.status='submitted' and exists(select 1 from jsonb_each(r.answers_json) a where a.value=to_jsonb(f.id::text))
        ))
      ))
    )
  )
$$;
create function private.file_object(p_path text,p_write boolean) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.files f where f.object_key=p_path and (
    (p_write and f.uploader_id=private.actor() and f.status='pending' and f.created_at>now()-interval '30 minutes')
      or (not p_write and private.file_access(f.id))
  ))
$$;

create function public.chapter_reserve_file(p_name text,p_mime text,p_size bigint,p_announcement uuid,p_campaign uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare file_id uuid := gen_random_uuid();
begin
  perform private.require(null);
  if (p_announcement is null)=(p_campaign is null) or p_mime not in ('image/jpeg','image/png','image/webp','application/pdf') then
    raise exception 'Invalid attachment.';
  end if;
  if p_announcement is not null then
    perform private.require('officer');
  elsif not private.campaign_audience(p_campaign) or exists(select 1 from public.form_campaigns where id=p_campaign and due_at<=clock_timestamp()) then
    raise exception 'This form is closed or unavailable.';
  end if;
  perform pg_advisory_xact_lock(79328612);
  if (select coalesce(sum(size_bytes),0) from public.files) + p_size > 161061273600 then raise exception 'Chapter storage is full.'; end if;
  insert into public.files(id,object_key,uploader_id,filename,mime_type,size_bytes)
    values(file_id,file_id::text,private.actor(),left(p_name,180),p_mime,p_size);
  if p_announcement is not null then insert into public.announcement_files values(file_id,p_announcement);
  else insert into public.form_files values(file_id,p_campaign); end if;
  return jsonb_build_object('id',file_id,'key',file_id::text);
end
$$;
create function public.chapter_finish_file(p_file uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require(null);
  update public.files f set status='ready' where f.id=p_file and f.uploader_id=private.actor() and f.status='pending'
    and exists(select 1 from storage.objects o where o.bucket_id=f.bucket and o.name=f.object_key and o.metadata->>'size'=f.size_bytes::text);
  if not found then raise exception 'Upload could not be confirmed.'; end if;
end
$$;
create function public.chapter_publish_form(p_form uuid,p_title text,p_schema jsonb,p_audience uuid,
  p_opens timestamptz,p_due timestamptz,p_members uuid[],p_template boolean,p_announcement uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare target_form uuid := p_form; version_id uuid; campaign_id uuid;
begin
  perform private.require('officer');
  if jsonb_typeof(p_schema->'fields') is distinct from 'array' or jsonb_array_length(p_schema->'fields') not between 1 and 60
    or p_schema->>'version' is distinct from '1' or pg_column_size(p_schema)>65536 then raise exception 'Invalid form definition.'; end if;
  if p_template then
    insert into public.form_templates(owner_role_id,title,schema_json) values('officer',btrim(p_title),p_schema) returning id into target_form;
    perform private.log('form.template_created',target_form);
    return target_form;
  end if;
  if target_form is null then
    insert into public.forms(owner_role_id,title) values('officer',btrim(p_title)) returning id into target_form;
  else
    perform 1 from public.forms f where f.id=p_form and f.status='active' and private.owns_role(f.owner_role_id) for update;
    if not found then raise exception 'Form is unavailable.'; end if;
    update public.forms set title=btrim(p_title) where id=p_form;
  end if;
  insert into public.form_versions(form_id,version,schema_json)
    select target_form,coalesce(max(v.version),0)+1,p_schema from public.form_versions v where v.form_id=target_form
    returning id into version_id;
  insert into public.form_campaigns(form_version_id,audience_id,opens_at,due_at,title)
    values(version_id,p_audience,coalesce(p_opens,now()),p_due,btrim(p_title)) returning id into campaign_id;
  if exists(select 1 from unnest(p_members) person where not private.in_audience(p_audience,person)) then
    raise exception 'All assignees must be part of the selected audience.';
  end if;
  insert into public.form_assignments select campaign_id,unnest(p_members) on conflict do nothing;
  if p_announcement is not null then insert into public.announcement_forms values(p_announcement,campaign_id); end if;
  perform private.log('form.published',campaign_id);
  return campaign_id;
end
$$;

create function public.chapter_answer_form(p_campaign uuid,p_answers jsonb,p_submit boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare version_id uuid; deadline timestamptz; definition jsonb; field jsonb; field_id text; field_kind text;
  visibility jsonb; value jsonb; cleaned jsonb := '{}'::jsonb;
begin
  perform private.require(null);
  perform pg_advisory_xact_lock(hashtextextended(p_campaign::text || private.actor()::text,0));
  select c.form_version_id,c.due_at,v.schema_json into version_id,deadline,definition
    from public.form_campaigns c join public.form_versions v on c.form_version_id=v.id
    where c.id=p_campaign and private.campaign_audience(c.id);
  if version_id is null or deadline<=clock_timestamp() then raise exception 'This form is closed or unavailable.'; end if;
  if jsonb_typeof(p_answers) is distinct from 'object' or pg_column_size(p_answers)>131072 then raise exception 'Invalid answers.'; end if;
  if exists(select 1 from public.form_responses where campaign_id=p_campaign and member_id=private.actor() and status='submitted') then
    raise exception 'You already submitted this form.';
  end if;
  for field in select * from jsonb_array_elements(definition->'fields') loop
    field_id := field->>'id'; field_kind := field->>'kind'; visibility := field->'when';
    if visibility is not null and (cleaned->(visibility->>'fieldId')) is distinct from visibility->'equals' then continue; end if;
    value := p_answers->field_id;
    if value is null or value in ('null'::jsonb,'""'::jsonb,'[]'::jsonb) then
      if p_submit and field->>'required'='true' then raise exception '% is required.',field->>'label'; end if;
      continue;
    end if;
    if not (case field_kind
      when 'short' then jsonb_typeof(value)='string' and length(value#>>'{}')<=300
      when 'long' then jsonb_typeof(value)='string' and length(value#>>'{}')<=8000
      when 'number' then jsonb_typeof(value)='number'
      when 'date' then jsonb_typeof(value)='string' and pg_input_is_valid(value#>>'{}','date') and (value#>>'{}') ~ '^\d{4}-\d{2}-\d{2}$'
      when 'checkbox' then jsonb_typeof(value)='boolean'
      when 'choice' then jsonb_typeof(value)='string' and (field->'options') @> jsonb_build_array(value)
      when 'multiple' then jsonb_typeof(value)='array' and (field->'options') @> value
      when 'file' then jsonb_typeof(value)='string' and exists(select 1 from public.files f join public.form_files l on l.file_id=f.id
        where f.id::text=value#>>'{}' and f.status='ready' and l.campaign_id=p_campaign and f.uploader_id=private.actor())
      else false end) then raise exception 'Invalid answer for %.',field->>'label'; end if;
    cleaned := cleaned || jsonb_build_object(field_id,value);
  end loop;
  if deadline<=clock_timestamp() then raise exception 'This form is closed.'; end if;
  insert into public.form_responses(campaign_id,member_id,form_version_id,answers_json,status,submitted_at)
    values(p_campaign,private.actor(),version_id,cleaned,case when p_submit then 'submitted' else 'draft' end,
      case when p_submit then clock_timestamp() end)
    on conflict(campaign_id,member_id) do update set answers_json=excluded.answers_json,
      status=excluded.status,submitted_at=excluded.submitted_at,updated_at=clock_timestamp();
  if p_submit then perform private.log('form.submitted',p_campaign); end if;
end
$$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values(
  'chapter-private','chapter-private',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf']
) on conflict(id) do nothing;
create policy chapter_storage_read on storage.objects for select to authenticated using(bucket_id='chapter-private' and private.file_object(name,false));
create policy chapter_storage_insert on storage.objects for insert to authenticated with check(bucket_id='chapter-private' and private.file_object(name,true));
do $$
declare t text; f regprocedure;
begin
  foreach t in array array['forms','form_versions','form_templates','form_campaigns','form_assignments','form_responses',
    'form_imported_responses','announcement_forms','files','announcement_files','form_files'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
  end loop;
  for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in (
    'chapter_reserve_file','chapter_finish_file','chapter_publish_form','chapter_answer_form') loop
    execute format('revoke execute on function %s from public, anon',f);
    execute format('grant execute on function %s to authenticated',f);
  end loop;
end
$$;
revoke execute on function private.owns_role(text),private.form_manager(uuid),private.campaign_audience(uuid),private.campaign_manager(uuid),private.file_access(uuid),private.file_object(text,boolean) from public, anon;
grant execute on function private.owns_role(text),private.form_manager(uuid),private.campaign_audience(uuid),private.campaign_manager(uuid),private.file_access(uuid),private.file_object(text,boolean) to authenticated;
grant select on public.forms,public.form_versions,public.form_templates,public.form_campaigns,public.form_assignments,public.form_responses,public.form_imported_responses,public.announcement_forms,public.files,public.announcement_files to authenticated;
create policy forms_select on public.forms for select to authenticated using(private.owns_role(owner_role_id));
create policy versions_select on public.form_versions for select to authenticated using(private.form_manager(id) or exists(
  select 1 from public.form_campaigns c where c.form_version_id=form_versions.id and private.campaign_audience(c.id)
));
create policy templates_select on public.form_templates for select to authenticated using(private.owns_role(owner_role_id));
create policy campaigns_select on public.form_campaigns for select to authenticated using(private.campaign_audience(id) or private.form_manager(form_version_id));
create policy form_assignments_select on public.form_assignments for select to authenticated using(member_id=private.actor() or private.campaign_manager(campaign_id));
create policy responses_select on public.form_responses for select to authenticated using(member_id=private.actor() or (status='submitted' and private.form_manager(form_version_id)));
create policy imported_select on public.form_imported_responses for select to authenticated using(private.form_manager(form_version_id));
create policy announcement_forms_select on public.announcement_forms for select to authenticated using(
  exists(select 1 from public.announcements a where a.id=announcement_id)
  and (private.campaign_audience(campaign_id) or private.campaign_manager(campaign_id))
);
create policy files_select on public.files for select to authenticated using(private.file_access(id));
create policy announcement_files_select on public.announcement_files for select to authenticated using(private.file_access(file_id));
commit;

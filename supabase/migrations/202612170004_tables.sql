begin;
create table public.data_tables (
  id uuid primary key default gen_random_uuid(), owner_role_id text not null references public.roles(id),
  audience_id uuid not null references public.audiences(id), name text not null check(length(btrim(name)) between 1 and 120),
  personal_rows boolean not null default false
);
create table public.data_columns (
  id uuid primary key default gen_random_uuid(), table_id uuid not null references public.data_tables(id),
  key text not null, label text not null check(length(btrim(label)) between 1 and 100), position integer not null,
  type text not null check(type in ('text','number','date','boolean','choice','formula')),
  constraints_json jsonb not null default '{}', formula_json jsonb,
  unique(id,table_id), unique(table_id,key), unique(table_id,position)
);
create table public.data_rows (
  id uuid primary key default gen_random_uuid(), table_id uuid not null references public.data_tables(id),
  subject_member_id uuid references public.members(id), revision integer not null default 0, created_at timestamptz not null default now(),
  unique(id,table_id)
);
create index rows_table_subject on public.data_rows(table_id,subject_member_id,created_at);
create table public.data_cells (
  row_id uuid not null, column_id uuid not null, table_id uuid not null, value_json jsonb not null,
  primary key(row_id,column_id),
  foreign key(row_id,table_id) references public.data_rows(id,table_id),
  foreign key(column_id,table_id) references public.data_columns(id,table_id)
);
create index cells_column_value on public.data_cells(column_id,value_json);
create table public.data_table_grants (
  table_id uuid references public.data_tables(id), role_id text references public.roles(id), can_edit boolean not null,
  primary key(table_id,role_id)
);
create table public.data_column_grants (
  column_id uuid references public.data_columns(id), role_id text references public.roles(id), can_edit boolean not null,
  primary key(column_id,role_id)
);
create table public.data_views (
  id uuid primary key default gen_random_uuid(), table_id uuid not null references public.data_tables(id),
  member_id uuid not null references public.members(id), name text not null check(length(btrim(name)) between 1 and 80),
  config_json jsonb not null, unique(table_id,member_id,name)
);
create function private.table_owner(p_table uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.data_tables t where t.id=p_table and private.owns_role(t.owner_role_id))
$$;
create function private.table_read(p_table uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.data_tables t where t.id=p_table and (private.visible(t.audience_id) or private.owns_role(t.owner_role_id)))
$$;
create function private.row_read(p_row uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.data_rows r join public.data_tables t on t.id=r.table_id where r.id=p_row and (
    private.owns_role(t.owner_role_id) or (private.visible(t.audience_id) and (not t.personal_rows or r.subject_member_id=private.actor()))
  ))
$$;
create function private.cell_edit(p_column uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.data_columns c where c.id=p_column and c.type<>'formula' and (
    private.table_owner(c.table_id) or (private.table_read(c.table_id) and exists(
      select 1 from public.member_roles r join public.data_table_grants t on t.role_id=r.role_id and t.table_id=c.table_id and t.can_edit
        join public.data_column_grants g on g.role_id=r.role_id and g.column_id=c.id and g.can_edit
      where r.member_id=private.actor()
    ))
  ))
$$;
create function public.chapter_table(p_name text,p_audience uuid,p_personal boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  perform private.require('officer');
  insert into public.data_tables(owner_role_id,audience_id,name,personal_rows) values('officer',p_audience,btrim(p_name),p_personal) returning id into new_id;
  perform private.log('table.created',new_id);
  return new_id;
end
$$;
create function public.chapter_column(p_table uuid,p_label text,p_type text,p_choices jsonb,p_formula jsonb,p_editors text[])
returns void language plpgsql security definer set search_path = '' as $$
declare new_id uuid:=gen_random_uuid();
begin
  perform private.require('officer');
  if not private.table_owner(p_table) then raise exception 'Table is unavailable.'; end if;
  perform 1 from public.data_tables where id=p_table for update;
  if (select count(*) from public.data_columns where table_id=p_table)>=40 then raise exception 'This table already has 40 columns.'; end if;
  if p_type='formula' and (
    coalesce(p_formula->>'op','') not in ('+','-','*','/') or
    not exists(select 1 from public.data_columns where id::text=p_formula->>'left' and table_id=p_table and type in ('number','formula')) or
    not exists(select 1 from public.data_columns where id::text=p_formula->>'right' and table_id=p_table and type in ('number','formula'))
  ) then raise exception 'Select two earlier numeric columns and a calculation.'; end if;
  if p_type='choice' and (jsonb_typeof(p_choices) is distinct from 'array' or jsonb_array_length(p_choices) not between 1 and 40) then
    raise exception 'Enter one to forty choices.';
  end if;
  insert into public.data_columns(id,table_id,key,label,position,type,constraints_json,formula_json)
    select new_id,p_table,new_id::text,btrim(p_label),coalesce(max(position),0)+1,p_type,
      case when p_type='choice' then jsonb_build_object('options',p_choices) else '{}'::jsonb end,
      case when p_type='formula' then p_formula end
    from public.data_columns where table_id=p_table;
  insert into public.data_table_grants select p_table,unnest(p_editors),true on conflict(table_id,role_id) do update set can_edit=true;
  insert into public.data_column_grants select new_id,unnest(p_editors),true on conflict do nothing;
  perform private.log('table.column_created',p_table);
end
$$;
create function public.chapter_column_access(p_column uuid,p_editors text[]) returns void language plpgsql security definer set search_path = '' as $$
declare parent_id uuid;
begin
  perform private.require('officer');
  select table_id into parent_id from public.data_columns where id=p_column and type<>'formula' for update;
  if not private.table_owner(parent_id) then raise exception 'Column is unavailable.'; end if;
  delete from public.data_column_grants where column_id=p_column;
  insert into public.data_table_grants select parent_id,unnest(p_editors),true on conflict(table_id,role_id) do update set can_edit=true;
  insert into public.data_column_grants select p_column,unnest(p_editors),true on conflict do nothing;
  perform private.log('table.column_access_changed',parent_id);
end
$$;
create function public.chapter_row(p_table uuid,p_member uuid) returns void language plpgsql security definer set search_path = '' as $$
declare table_config public.data_tables;
begin
  perform private.require('officer');
  select * into table_config from public.data_tables where id=p_table;
  if not private.table_owner(p_table) then raise exception 'Table is unavailable.'; end if;
  if table_config.personal_rows and p_member is null then raise exception 'Assign personal rows to a member.'; end if;
  insert into public.data_rows(table_id,subject_member_id) values(p_table,p_member);
  perform private.log('table.row_created',p_table);
end
$$;
create function public.chapter_save_row(p_row uuid,p_revision integer,p_values jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare row_record public.data_rows; item record; col public.data_columns; value jsonb;
begin
  perform private.require(null);
  select * into row_record from public.data_rows where id=p_row for update;
  if row_record.id is null or not private.row_read(p_row) then raise exception 'Row is unavailable.'; end if;
  if row_record.revision is distinct from p_revision then raise exception 'This row changed. Reload the current row and review your edits.' using errcode='40001'; end if;
  if jsonb_typeof(p_values) is distinct from 'object' or pg_column_size(p_values)>65536 then raise exception 'Invalid row.'; end if;
  for item in select key,val from jsonb_each(p_values) x(key,val) loop
    select * into col from public.data_columns c where c.table_id=row_record.table_id and c.id::text=item.key;
    if col.id is null or not private.cell_edit(col.id) then raise exception 'This column is read-only.'; end if;
    value:=item.val;
    if value='null'::jsonb then
      delete from public.data_cells where row_id=p_row and column_id=col.id;
      continue;
    end if;
    if not (case col.type
      when 'text' then jsonb_typeof(value)='string' and length(value#>>'{}')<=4000
      when 'number' then jsonb_typeof(value)='number' and abs((value#>>'{}')::numeric)<=1e12
      when 'date' then jsonb_typeof(value)='string' and pg_input_is_valid(value#>>'{}','date') and (value#>>'{}') ~ '^\d{4}-\d{2}-\d{2}$'
      when 'boolean' then jsonb_typeof(value)='boolean'
      when 'choice' then jsonb_typeof(value)='string' and (col.constraints_json->'options') @> jsonb_build_array(value)
      else false end) then raise exception 'Invalid value for %.',col.label; end if;
    insert into public.data_cells(row_id,column_id,table_id,value_json) values(p_row,col.id,col.table_id,value)
      on conflict(row_id,column_id) do update set value_json=excluded.value_json;
  end loop;
  update public.data_rows set revision=revision+1 where id=p_row returning revision into row_record.revision;
  perform private.log('table.row_updated',p_row);
  return row_record.revision;
end
$$;
create function public.chapter_save_view(p_table uuid,p_name text,p_config jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require(null);
  if not private.table_read(p_table) or jsonb_typeof(p_config) is distinct from 'object' or pg_column_size(p_config)>2048 then
    raise exception 'View is unavailable.';
  end if;
  insert into public.data_views(table_id,member_id,name,config_json) values(p_table,private.actor(),btrim(p_name),p_config)
    on conflict(table_id,member_id,name) do update set config_json=excluded.config_json;
end
$$;
create function public.chapter_editable_columns(p_table uuid) returns setof uuid language sql stable security definer set search_path = '' as $$
  select id from public.data_columns where table_id=p_table and private.cell_edit(id)
$$;
do $$
declare t text; f regprocedure;
begin
  foreach t in array array['data_tables','data_columns','data_rows','data_cells','data_table_grants','data_column_grants','data_views'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
  end loop;
  for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in (
    'chapter_table','chapter_column','chapter_column_access','chapter_row','chapter_save_row','chapter_save_view','chapter_editable_columns') loop
    execute format('revoke execute on function %s from public, anon',f);
    execute format('grant execute on function %s to authenticated',f);
  end loop;
end
$$;
revoke execute on function private.table_owner(uuid),private.table_read(uuid),private.row_read(uuid),private.cell_edit(uuid) from public, anon;
grant execute on function private.table_owner(uuid),private.table_read(uuid),private.row_read(uuid),private.cell_edit(uuid) to authenticated;
grant select on public.data_tables,public.data_columns,public.data_rows,public.data_cells,public.data_column_grants,public.data_views to authenticated;
create policy table_select on public.data_tables for select to authenticated using(private.table_read(id));
create policy column_select on public.data_columns for select to authenticated using(private.table_read(table_id));
create policy row_select on public.data_rows for select to authenticated using(private.row_read(id));
create policy cell_select on public.data_cells for select to authenticated using(private.row_read(row_id));
create policy column_grants_select on public.data_column_grants for select to authenticated using(exists(
  select 1 from public.data_columns c where c.id=column_id and private.table_owner(c.table_id)
));
create policy view_select on public.data_views for select to authenticated using(member_id=private.actor() and private.table_read(table_id));
commit;

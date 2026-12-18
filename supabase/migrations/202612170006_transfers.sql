begin;
create function public.chapter_google_connection(p_connected boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require('officer');
  if p_connected then insert into public.integration_connections(member_id) values(private.actor())
    on conflict(member_id) do update set connected_at=now();
  else delete from public.integration_connections where member_id=private.actor(); end if;
end
$$;
create function public.chapter_stage_transfer(p_kind text,p_source text,p_payload jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform private.require('officer');
  if length(p_source)>400 or pg_column_size(p_payload)>4194304 then raise exception 'The transfer exceeds the supported preview size.'; end if;
  insert into public.transfer_runs(actor_id,kind,source_id,payload) values(private.actor(),p_kind,p_source,p_payload) returning id into result_id;
  return result_id;
end
$$;
create function public.chapter_commit_transfer(p_run uuid,p_key integer,p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare run public.transfer_runs; resource_id uuid; version_id uuid; row_id uuid; row_data jsonb; row_key text;
  col record; ordinal integer; added integer:=0; duplicates integer:=0; summary jsonb; sheet_headers jsonb;
begin
  perform private.require('officer');
  select * into run from public.transfer_runs where id=p_run and actor_id=private.actor() for update;
  if run.id is null or run.created_at<now()-interval '1 day' then raise exception 'Create a fresh transfer preview.'; end if;
  if run.status='completed' then return run.result; end if;
  if run.status<>'staged' or run.kind not in ('sheet_import','form_import') then raise exception 'Transfer is unavailable.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(run.kind||run.source_id,0));
  select internal_id into resource_id from public.external_record_links
    where provider='google' and kind=run.kind and source_id=run.source_id and external_id='resource';
  if resource_id is not null and (
    (run.kind='sheet_import' and not private.table_owner(resource_id)) or
    (run.kind='form_import' and not exists(select 1 from public.forms f where f.id=resource_id and private.owns_role(f.owner_role_id)))
  ) then raise exception 'The chapter destination for this source belongs to another officer role.'; end if;
  if run.kind='sheet_import' then
    sheet_headers:=run.payload->'headers';
    if p_key is null or p_key<0 or p_key>=jsonb_array_length(sheet_headers) then raise exception 'Choose the stable ID column.'; end if;
    if jsonb_array_length(sheet_headers) not between 1 and 40 then raise exception 'Import up to forty columns.'; end if;
    if resource_id is null then
      insert into public.data_tables(owner_role_id,audience_id,name)
        values('officer','00000000-0000-4000-8000-000000000002',left(btrim(p_name),120)) returning id into resource_id;
      insert into public.data_columns(table_id,key,label,position,type)
        select resource_id,'sheet:'||i,left(coalesce(nullif(btrim(header),''),'Column '||i),100),i,'text'
        from jsonb_array_elements_text(sheet_headers) with ordinality as x(header,i);
      insert into public.external_record_links values('google',run.kind,run.source_id,'resource',resource_id);
      insert into public.external_record_links values('google','sheet_key:'||p_key,run.source_id,'mapping',resource_id);
    elsif not exists(select 1 from public.external_record_links e where provider='google' and kind='sheet_key:'||p_key and source_id=run.source_id and external_id='mapping')
      or exists(select 1 from jsonb_array_elements_text(sheet_headers) with ordinality as x(header,i)
        where not exists(select 1 from public.data_columns c where c.table_id=resource_id and c.key='sheet:'||i
          and c.label=left(coalesce(nullif(btrim(header),''),'Column '||i),100)))
      or (select count(*) from public.data_columns where table_id=resource_id and key like 'sheet:%')<>jsonb_array_length(sheet_headers)
    then raise exception 'The sheet column layout or key changed. Restore the original mapping or import a separate tab.'; end if;
    for row_data in select * from jsonb_array_elements(run.payload->'rows') loop
      row_key:=nullif(btrim(row_data->>p_key),'');
      if row_key is null or length(row_key)>250 then raise exception 'Every row needs an ID of 1–250 characters in the selected column.'; end if;
      if exists(select 1 from public.external_record_links where provider='google' and kind='sheet_row' and source_id=run.source_id and external_id=row_key) then
        duplicates:=duplicates+1; continue;
      end if;
      insert into public.data_rows(table_id) values(resource_id) returning id into row_id;
      for col in select id,position from public.data_columns where table_id=resource_id and key like 'sheet:%' loop
        ordinal:=col.position-1;
        if nullif(row_data->>ordinal,'') is not null then
          insert into public.data_cells(row_id,column_id,table_id,value_json) values(row_id,col.id,resource_id,to_jsonb(left(row_data->>ordinal,4000)));
        end if;
      end loop;
      insert into public.external_record_links values('google','sheet_row',run.source_id,row_key,row_id);
      added:=added+1;
    end loop;
    summary:=jsonb_build_object('table',resource_id,'added',added,'duplicates',duplicates);
  else
    if jsonb_typeof(run.payload->'definition'->'fields') is distinct from 'array' or
      jsonb_array_length(run.payload->'definition'->'fields') not between 1 and 60 then raise exception 'No supported form fields to import.'; end if;
    if resource_id is null then
      insert into public.forms(owner_role_id,title) values('officer',left(btrim(p_name),160)) returning id into resource_id;
      insert into public.external_record_links values('google',run.kind,run.source_id,'resource',resource_id);
    end if;
    select v.id into version_id from public.form_versions v where v.form_id=resource_id and v.schema_json=run.payload->'definition'
      order by version desc limit 1;
    if version_id is null then
      perform 1 from public.forms where id=resource_id for update;
      insert into public.form_versions(form_id,version,schema_json)
        select resource_id,coalesce(max(version),0)+1,run.payload->'definition' from public.form_versions where form_id=resource_id returning id into version_id;
      insert into public.form_templates(owner_role_id,title,schema_json)
        values('officer',left(btrim(p_name),160),run.payload->'definition');
    end if;
    insert into public.form_imported_responses(form_version_id,source_form_id,source_response_id,answers_json,submitted_at)
      select version_id,run.source_id,item->>'id',item->'answers',(item->>'submittedAt')::timestamptz
      from jsonb_array_elements(run.payload->'responses') item on conflict(source_form_id,source_response_id) do nothing;
    get diagnostics added=row_count;
    duplicates:=jsonb_array_length(run.payload->'responses')-added;
    summary:=jsonb_build_object('form',resource_id,'version',version_id,'added',added,'duplicates',duplicates);
  end if;
  update public.transfer_runs set status='completed',result=summary,payload='{}' where id=p_run;
  perform private.log('transfer.imported',p_run);
  return summary;
end
$$;
create function public.chapter_finish_export(p_run uuid,p_result jsonb,p_ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require('officer');
  update public.transfer_runs set status=case when p_ok then 'completed' else 'failed' end,result=p_result,payload='{}'
    where id=p_run and actor_id=private.actor() and status='staged' and kind in ('sheet_export','form_export');
  if found then perform private.log('transfer.exported',p_run); end if;
end
$$;
revoke execute on function public.chapter_google_connection(boolean),public.chapter_stage_transfer(text,text,jsonb),public.chapter_commit_transfer(uuid,integer,text),public.chapter_finish_export(uuid,jsonb,boolean) from public,anon;
grant execute on function public.chapter_google_connection(boolean),public.chapter_stage_transfer(text,text,jsonb),public.chapter_commit_transfer(uuid,integer,text),public.chapter_finish_export(uuid,jsonb,boolean) to authenticated;
commit;

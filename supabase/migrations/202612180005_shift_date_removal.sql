begin;

create function public.chapter_update_shift_roster(
  p_schedule uuid,p_version integer,p_days jsonb,p_removed date[],p_reset boolean
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  next_version integer;
  changed integer := jsonb_array_length(p_days);
  removed integer := cardinality(p_removed);
begin
  perform private.require('officer');
  if changed is null or removed is null or p_reset is null or changed+removed>370
    or (p_reset and changed+removed<>0)
    or exists(select 1 from jsonb_array_elements(p_days) d where (d->>'day')::date=any(p_removed))
    or array_position(p_removed,null) is not null then
    raise exception 'Invalid roster changes.';
  end if;

  if changed>0 then
    next_version := public.chapter_save_shift_days(p_schedule,p_version,p_days);
  else
    -- Check permission and reserve the version before deleting assignments and dates.
    update public.shift_schedules set version=version+1
    where id=p_schedule and version=p_version
      and (shared or owner_id=private.actor() or private.can('admin'))
    returning version into next_version;
    if not found then raise exception 'The roster changed. Reload it and try again.' using errcode='40001'; end if;
  end if;

  if p_reset then
    delete from public.shift_days where schedule_id=p_schedule;
    perform private.log('shift.roster_reset',p_schedule);
  elsif removed>0 then
    delete from public.shift_days where schedule_id=p_schedule and day=any(p_removed);
    perform private.log('shift.dates_removed',p_schedule);
  end if;

  return next_version;
end
$$;

revoke execute on function public.chapter_update_shift_roster(uuid,integer,jsonb,date[],boolean) from public,anon;
grant execute on function public.chapter_update_shift_roster(uuid,integer,jsonb,date[],boolean) to authenticated;
notify pgrst,'reload schema';
commit;

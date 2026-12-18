begin;

create function public.chapter_delete_shift_schedule(p_schedule uuid,p_version integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require('officer');
  delete from public.shift_schedules
  where id=p_schedule and version=p_version
    and (shared or owner_id=private.actor() or private.can('admin'));
  if not found then
    raise exception 'The schedule changed or is no longer editable.' using errcode='40001';
  end if;
  perform private.log('shift.schedule_deleted',p_schedule);
end
$$;

revoke execute on function public.chapter_delete_shift_schedule(uuid,integer) from public,anon;
grant execute on function public.chapter_delete_shift_schedule(uuid,integer) to authenticated;
notify pgrst,'reload schema';
commit;

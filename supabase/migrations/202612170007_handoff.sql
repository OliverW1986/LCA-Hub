begin;
create function public.chapter_handoff(p_from uuid,p_to uuid,p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare administrator uuid;
begin
  perform private.require('admin');
  perform pg_advisory_xact_lock(79328611);
  perform private.require('admin');
  administrator:=private.actor();
  if p_from is null or p_to is null or p_from=p_to or p_role not in ('admin','officer') then raise exception 'Select two different members and an officer role.'; end if;
  if not exists(select 1 from public.member_roles r join public.members m on m.id=r.member_id
    where m.status='active' and r.member_id=p_from and r.role_id=p_role)
    or not exists(select 1 from public.members where id=p_to and status='active') then
    raise exception 'The outgoing member must hold the role and the incoming member must be active.';
  end if;
  insert into public.member_roles values(p_to,p_role) on conflict do nothing;
  delete from public.member_roles where member_id=p_from and role_id=p_role;
  insert into public.member_roles values(p_from,'member') on conflict do nothing;
  insert into public.audit_events(actor_id,action,target_id) values
    (administrator,'role.handoff_from',p_from),(administrator,'role.handoff_to',p_to);
end
$$;
create function public.chapter_save_settings(p_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require('admin');
  if length(btrim(coalesce(p_name,''))) not between 1 and 120 then raise exception 'Enter a chapter name.'; end if;
  update public.chapter_settings set chapter_name=btrim(p_name) where id;
  perform private.log('chapter.settings_saved',null);
end
$$;
revoke execute on function public.chapter_handoff(uuid,uuid,text),public.chapter_save_settings(text) from public,anon;
grant execute on function public.chapter_handoff(uuid,uuid,text),public.chapter_save_settings(text) to authenticated;
commit;

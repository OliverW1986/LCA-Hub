begin;
create function public.chapter_officer_role(p_label text) returns void language plpgsql security definer set search_path = '' as $$
declare role_key text := 'officer-'||gen_random_uuid();
begin
  perform private.require('admin');
  if length(btrim(coalesce(p_label,''))) not between 1 and 70 then raise exception 'Enter an officer role name.'; end if;
  perform pg_advisory_xact_lock(79328611);
  if exists(select 1 from public.roles where lower(label)=lower(btrim(p_label))) then raise exception 'That role already exists.'; end if;
  insert into public.roles values(role_key,btrim(p_label));
  insert into public.role_capabilities values(role_key,'officer');
  insert into public.audience_roles values('00000000-0000-4000-8000-000000000002',role_key);
  perform private.log('officer_role.created',null);
end
$$;
create function private.primary_officer_role() returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select r.role_id from public.member_roles r join public.role_capabilities c using(role_id)
    where r.member_id=private.actor() and c.capability='officer' and r.role_id not in ('admin','officer')
    order by r.role_id limit 1),'officer')
$$;
-- Resource creation uses the creator's named officer role. Administrator and
-- general officer accounts can still create resources for the general role.
create function private.set_officer_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_role_id='officer' then new.owner_role_id:=private.primary_officer_role(); end if;
  return new;
end
$$;
create trigger form_owner before insert on public.forms for each row execute function private.set_officer_owner();
create trigger template_owner before insert on public.form_templates for each row execute function private.set_officer_owner();
create trigger data_table_owner before insert on public.data_tables for each row execute function private.set_officer_owner();
create trigger automation_owner before insert on public.automation_rules for each row execute function private.set_officer_owner();

create or replace function public.chapter_handoff(p_from uuid,p_to uuid,p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare administrator uuid;
begin
  perform private.require('admin');
  perform pg_advisory_xact_lock(79328611);
  perform private.require('admin');
  administrator:=private.actor();
  if p_from is null or p_to is null or p_from=p_to or not exists(select 1 from public.role_capabilities
    where role_id=p_role and capability='officer') then raise exception 'Select two different members and an officer role.'; end if;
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
revoke execute on function private.primary_officer_role(),private.set_officer_owner() from public,anon,authenticated;
revoke execute on function public.chapter_officer_role(text) from public,anon;
grant execute on function public.chapter_officer_role(text) to authenticated;
commit;

begin;
insert into auth.users(id,email,email_confirmed_at) values
  ('10000000-0000-4000-8000-000000000001','admin@example.org',now()),
  ('10000000-0000-4000-8000-000000000002','member@example.org',now()),
  ('10000000-0000-4000-8000-000000000003','invited@example.org',now()),
  ('10000000-0000-4000-8000-000000000004','microsoft-test-invited@example.org',now()),
  ('10000000-0000-4000-8000-000000000005','microsoft-test-unverified@example.org',now());
insert into auth.identities(user_id,provider,provider_id,identity_data) values
  ('10000000-0000-4000-8000-000000000003','google','chapter-test-google',
    '{"email":"invited@example.org","email_verified":true,"sub":"chapter-test-google"}'),
  ('10000000-0000-4000-8000-000000000004','azure','chapter-test-azure-verified',
    '{"email":"microsoft-test-invited@example.org","email_verified":true,"sub":"chapter-test-azure-verified"}'),
  ('10000000-0000-4000-8000-000000000005','azure','chapter-test-azure-unverified',
    '{"email":"microsoft-test-unverified@example.org","email_verified":false,"sub":"chapter-test-azure-unverified"}');
insert into public.members(id,auth_user_id,display_name) values
  ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Test Administrator'),
  ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Test Member');
insert into public.member_roles values
  ('20000000-0000-4000-8000-000000000001','admin'),
  ('20000000-0000-4000-8000-000000000002','member');
insert into public.member_contacts values
  ('20000000-0000-4000-8000-000000000002','member@example.org',false);

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true),
  set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","aal":"aal1"}',true);
do $$
begin
  if private.can('admin') or private.actor() is not null then raise exception 'Privilege leaked before MFA'; end if;
  begin
    perform public.chapter_invite('invited@example.org','member');
    raise exception 'MFA bypass';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.chapter_pending_invitations();
    raise exception 'Invite codes were available before MFA';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.chapter_remove_member('20000000-0000-4000-8000-000000000002');
    raise exception 'Member removal bypassed MFA';
  exception when insufficient_privilege then null;
  end;
end
$$;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
select set_config('lca.test.token',public.chapter_invite('invited@example.org','member'),true);
select set_config('lca.test.revoked',current_setting('lca.test.token'),true);
select set_config('lca.test.revoked_id',(select id::text from public.chapter_pending_invitations()
  where email='invited@example.org'),true);
select set_config('lca.test.token',public.chapter_invite('invited@example.org','member'),true);
select set_config('lca.test.azure_verified',public.chapter_invite('microsoft-test-invited@example.org','member'),true);
select set_config('lca.test.azure_unverified',public.chapter_invite('microsoft-test-unverified@example.org','member'),true);
do $$
begin
  if (select code from public.chapter_pending_invitations() where email='invited@example.org')
    is distinct from current_setting('lca.test.token') then
    raise exception 'Pending list did not return the current invite code';
  end if;
  if exists(select 1 from public.chapter_pending_invitations() where id=current_setting('lca.test.revoked_id')::uuid) then
    raise exception 'Revoked code appeared in the pending list';
  end if;
  if not exists(select 1 from public.member_contacts where email='member@example.org' and not share_email) then
    raise exception 'Administrator could not read the member contact';
  end if;
end
$$;

-- Invites issued before this migration show no code and still redeem normally.
reset role;
update public.invitations set encrypted_code=null where email='microsoft-test-invited@example.org';
set local role authenticated;
do $$
begin
  if not exists(select 1 from public.chapter_pending_invitations()
    where email='microsoft-test-invited@example.org' and code is null) then
    raise exception 'An existing hash-only invite was missing from the pending list';
  end if;
end
$$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000005',true),
  set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000005","aal":"aal1","amr":[{"method":"oauth"}]}',true);
do $$
begin
  begin
    perform public.chapter_pending_invitations();
    raise exception 'Non-admin read invite codes';
  exception when insufficient_privilege then null;
  end;
  begin
    if public.chapter_redeem(current_setting('lca.test.azure_unverified'),'Unverified Microsoft invitee') then
      raise exception 'Unverified Microsoft identity redeemed an invitation';
    end if;
  end;
  if public.my_account() is not null then raise exception 'Unverified Microsoft identity gained a membership'; end if;
end
$$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true),
  set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000004","aal":"aal1","amr":[{"method":"oauth"}]}',true);
do $$
declare correct text:=current_setting('lca.test.azure_verified');
  wrong text:=case when correct='AAAAAA' then 'BBBBBB' else 'AAAAAA' end;
begin
  if correct !~ '^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$' then raise exception 'Unexpected invite code format'; end if;
  for attempt in 1..5 loop
    if public.chapter_redeem(wrong,'Verified Microsoft invitee') then raise exception 'Wrong code succeeded'; end if;
  end loop;
  if public.chapter_redeem(correct,'Verified Microsoft invitee') then raise exception 'Locked code succeeded'; end if;
end $$;
reset role;
update public.invitations set blocked_until=clock_timestamp()-interval '1 second'
  where email='microsoft-test-invited@example.org' and revoked_at is null;
set local role authenticated;
do $$ begin
  if not public.chapter_redeem(lower(current_setting('lca.test.azure_verified')),'Verified Microsoft invitee') then
    raise exception 'Verified Microsoft invite failed';
  end if;
end $$;
do $$
begin
  if public.my_account()->>'role' is distinct from 'Member' then
    raise exception 'Verified Microsoft invitee did not get the member role';
  end if;
end
$$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true),
  set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
reset role;
insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
values ('10000000-0000-4000-8000-000000000006','request-test@example.org',null,
  '{"provider":"email"}','{"display_name":"Test applicant","chapter_phone":"+12025550110"}');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000006',true),
  set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000006","aal":"aal1","amr":[{"method":"password"}]}',true);
do $$
begin
  begin
    perform public.chapter_request_access();
    raise exception 'Unverified password user requested access' using errcode='ZZ001';
  exception when raise_exception then null;
  end;
end
$$;
reset role;
update auth.users set email_confirmed_at=now() where id='10000000-0000-4000-8000-000000000006';
set local role authenticated;
select public.chapter_request_access();
select public.chapter_request_access();
do $$
begin
  if public.my_account() is not null or (select count(*) from public.access_requests)<>1
    or not exists(select 1 from public.access_requests where status='pending' and phone='+12025550110') then
    raise exception 'A verified request created access or was duplicated';
  end if;
  begin
    perform public.chapter_review_access(auth.uid(),true);
    raise exception 'Applicant approved their own request' using errcode='ZZ001';
  exception when insufficient_privilege then null;
  end;
  if public.chapter_redeem(current_setting('lca.test.azure_verified'),'Applicant') then
    raise exception 'Password session redeemed an OAuth invitation';
  end if;
end
$$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true),
  set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
select public.chapter_review_access('10000000-0000-4000-8000-000000000006',true);
do $$
begin
  if not exists(select 1 from public.access_requests where user_id='10000000-0000-4000-8000-000000000006'
    and status='approved' and phone is null) then
    raise exception 'Approval did not update the request';
  end if;
  if not exists(select 1 from public.members m join public.member_roles r on r.member_id=m.id
      join public.member_phones p on p.member_id=m.id
      where m.display_name='Test applicant' and r.role_id='member' and p.phone='+12025550110') then
    raise exception 'Approval did not create a member with their phone';
  end if;
end
$$;
select set_config('lca.test.news',public.chapter_publish('Officer announcement','{"type":"doc"}','00000000-0000-4000-8000-000000000002',now(),false)::text,true);
select set_config('lca.test.file',(public.chapter_reserve_file('test.pdf','application/pdf',6,current_setting('lca.test.news')::uuid,null)->>'id'),true);
select set_config('lca.test.event',public.chapter_event('Chapter meeting','','','Meeting','00000000-0000-4000-8000-000000000001',
  now()+interval '2 hours',now()+interval '3 hours',1,now()+interval '1 hour')::text,true);
select set_config('lca.test.form',public.chapter_publish_form(null,'Test form','{"version":1,"fields":[
  {"id":"30000000-0000-4000-8000-000000000001","kind":"checkbox","label":"Gate","required":false},
  {"id":"30000000-0000-4000-8000-000000000002","kind":"short","label":"Notes","required":true,
    "when":{"fieldId":"30000000-0000-4000-8000-000000000001","equals":true}}
]}','00000000-0000-4000-8000-000000000001',now()-interval '1 hour',now()+interval '1 hour','{}',false)::text,true);
select set_config('lca.test.expired',public.chapter_publish_form(null,'Expired form',
  '{"version":1,"fields":[{"id":"30000000-0000-4000-8000-000000000003","kind":"short","label":"Example","required":false}]}',
  '00000000-0000-4000-8000-000000000001',now()-interval '2 hours',now()-interval '1 hour','{}',false)::text,true);
select set_config('lca.test.table',public.chapter_table('Test table','00000000-0000-4000-8000-000000000001',true)::text,true);
select public.chapter_column(current_setting('lca.test.table')::uuid,'Count','number',null,null,array['member']);
select public.chapter_column(current_setting('lca.test.table')::uuid,'Private edit','number',null,null,'{}');
select public.chapter_row(current_setting('lca.test.table')::uuid,'20000000-0000-4000-8000-000000000002');
select public.chapter_row(current_setting('lca.test.table')::uuid,'20000000-0000-4000-8000-000000000001');
select public.chapter_duty(null,'Test cleanup','20000000-0000-4000-8000-000000000002',
  (now()+interval '2 days') at time zone 'America/Chicago',7,true);
do $$
declare first_run uuid; second_run uuid; result jsonb;
begin
  first_run:=public.chapter_stage_transfer('sheet_import','test-source:Sheet1','{"headers":["ID","Name"],"rows":[["41","Sample"]]}');
  result:=public.chapter_commit_transfer(first_run,0,'Test sheet');
  if result->>'added' is distinct from '1' then raise exception 'First import did not add its row: %',result; end if;
  second_run:=public.chapter_stage_transfer('sheet_import','test-source:Sheet1','{"headers":["ID","Name"],"rows":[["41","Sample"]]}');
  result:=public.chapter_commit_transfer(second_run,0,'Test sheet');
  if result->>'duplicates' is distinct from '1' then raise exception 'Reimport duplicated a row: %',result; end if;
end
$$;

reset role;
do $$
begin
  if private.before_user_created('{"user":{"email":"invited@example.org"}}')<>'{}'::jsonb then raise exception 'Invitation hook blocked invited address'; end if;
  if not private.before_user_created('{"user":{"email":"other@example.org"}}')?'error' then raise exception 'Invitation hook opened registration'; end if;
end
$$;
insert into storage.objects(bucket_id,name,metadata) values('chapter-private',current_setting('lca.test.file'),'{"size":6}');
set local role authenticated;
select public.chapter_finish_file(current_setting('lca.test.file')::uuid);

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true),
  set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","aal":"aal1","amr":[{"method":"oauth"}]}',true);
do $$
begin
  begin
    if public.chapter_redeem(current_setting('lca.test.revoked'),'Invitee') then raise exception 'Revoked invitation worked'; end if;
  end;
  if not public.chapter_redeem(current_setting('lca.test.token'),'Invitee','+12025550111') then raise exception 'Valid invitation failed'; end if;
  if (select phone from public.member_phones) is distinct from '+12025550111' then
    raise exception 'Invite redemption did not save the phone or a private phone leaked';
  end if;
  perform public.chapter_set_phone('+442079460958');
  if (select phone from public.member_phones) is distinct from '+442079460958' then
    raise exception 'Self-service phone update failed';
  end if;
  begin
    perform public.chapter_set_phone('invalid');
    raise exception 'Invalid phone was accepted' using errcode='ZZ001';
  exception when raise_exception then null;
  end;
  begin
    perform public.chapter_edit_member_profile('20000000-0000-4000-8000-000000000002','Changed',null);
    raise exception 'Non-admin edited another profile';
  exception when insufficient_privilege then null;
  end;
  perform public.chapter_set_phone(null);
  if exists(select 1 from public.member_phones) then raise exception 'Self-service phone removal failed'; end if;
  if public.chapter_redeem(current_setting('lca.test.token'),'Invitee') then raise exception 'Invitation replay worked'; end if;
end
$$;
select public.chapter_registration(current_setting('lca.test.event')::uuid,true);
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true),
  set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","aal":"aal1"}',true);
do $$
declare target uuid; writable uuid; readonly uuid; answer jsonb;
begin
  if exists(select 1 from public.announcements where id=current_setting('lca.test.news')::uuid)
    or exists(select 1 from public.files where id=current_setting('lca.test.file')::uuid) then
    raise exception 'Private announcement or attachment leaked';
  end if;
  if (select count(*) from public.data_rows where table_id=current_setting('lca.test.table')::uuid)<>1 then
    raise exception 'Personal row policy failed';
  end if;
  begin
    perform public.chapter_registration(current_setting('lca.test.event')::uuid,true);
    raise exception 'Over-capacity event registration succeeded' using errcode='ZZ001';
  exception when raise_exception then null;
  end;
  begin
    perform public.chapter_answer_form(current_setting('lca.test.expired')::uuid,'{}',true);
    raise exception 'Expired form submission succeeded' using errcode='ZZ001';
  exception when raise_exception then null;
  end;
  perform public.chapter_answer_form(current_setting('lca.test.form')::uuid,
    '{"30000000-0000-4000-8000-000000000001":false,"30000000-0000-4000-8000-000000000002":"hidden"}',true);
  select answers_json into answer from public.form_responses where campaign_id=current_setting('lca.test.form')::uuid;
  if answer is distinct from '{"30000000-0000-4000-8000-000000000001":false}'::jsonb then raise exception 'Hidden answer was not removed'; end if;
  select id into target from public.data_rows where table_id=current_setting('lca.test.table')::uuid;
  select id into writable from public.data_columns where table_id=current_setting('lca.test.table')::uuid and position=1;
  select id into readonly from public.data_columns where table_id=current_setting('lca.test.table')::uuid and position=2;
  perform public.chapter_save_row(target,0,jsonb_build_object(writable,5));
  begin
    perform public.chapter_save_row(target,0,jsonb_build_object(writable,6));
    raise exception 'Stale write was accepted' using errcode='ZZ001';
  exception when serialization_failure then null;
  end;
  begin
    perform public.chapter_save_row(target,1,jsonb_build_object(readonly,6));
    raise exception 'Read-only write was accepted' using errcode='ZZ001';
  exception when raise_exception then null;
  end;
end
$$;

reset role;
set local role chapter_worker;
select private.worker_tick();
select private.worker_tick();
reset role;
do $$
begin
  if (select count(*) from public.notifications where source_key='announcement:'||current_setting('lca.test.news'))<>1 then
    raise exception 'Scheduled notifications were not scoped or idempotent';
  end if;
  if (select count(*) from public.duty_occurrences where schedule_id in(select id from public.duty_schedules where title='Test cleanup'))<>1 then
    raise exception 'Recurring duty occurrence was missing or duplicated';
  end if;
end
$$;
-- Exercise roster writes as an officer and contact reads as an ordinary member.
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true),
  set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$
declare
  sober uuid := (select id from public.shift_schedules where name='Sober Shifts');
  today date := (now() at time zone 'America/Chicago')::date;
  schedule uuid;
  version integer;
  roster jsonb;
begin
  perform public.chapter_save_shift_days(sober,0,'[
    {"day":"2026-03-07","status":"published","required":[null,null,null],"members":[[],[],[]]},
    {"day":"2026-10-31","status":"published","required":[null,null,null],"members":[[],[],[]]}
  ]');
  schedule := public.chapter_save_shift_schedule(null,0,'{
    "name":"Test Shift","roles":[{"label":"Driver","required":2},{"label":"Monitor","required":1}],
    "starts":"00:00","ends":"00:00","nextDay":true,"showHome":true,"shared":false,
    "reminderTime":"00:00","reminderText":"{schedule}: {roles} at {start}"
  }');
  perform set_config('lca.test.shift_schedule',schedule::text,true);
  roster := jsonb_build_array(
    jsonb_build_object('day',today,'status','published','required','[null,0]'::jsonb,
      'members','[["20000000-0000-4000-8000-000000000001","20000000-0000-4000-8000-000000000001"],["20000000-0000-4000-8000-000000000001"]]'::jsonb),
    jsonb_build_object('day',today+1,'status','published','required','[null,null]'::jsonb,
      'members','[["20000000-0000-4000-8000-000000000001"],[]]'::jsonb),
    jsonb_build_object('day',today+2,'status','not_needed','required','[null,null]'::jsonb,'members','[[],[]]'::jsonb)
  );
  version := public.chapter_save_shift_days(schedule,0,roster);
  if version <> 1 or (select count(*) from public.shift_assignments a join public.shift_days d on d.id=a.shift_id
    where d.schedule_id=schedule and d.day=today) <> 2 then
    raise exception 'Bulk save did not deduplicate assignees per role';
  end if;
  begin
    perform public.chapter_save_shift_days(schedule,0,roster);
    raise exception 'Stale roster save succeeded';
  exception when serialization_failure then null;
  end;
  if not exists(select 1 from public.chapter_shift_conflicts(sober,today,today)
    where member_id='20000000-0000-4000-8000-000000000001') then
    raise exception 'An overlap with another published schedule was missed';
  end if;
  perform public.chapter_set_phone('+12025550142');
end $$;
reset role;

do $$
begin
  if (select ends_at-starts_at from private.published_shifts where day='2026-03-07' and name='Sober Shifts')
      is distinct from interval '23 hours'
    or (select ends_at-starts_at from private.published_shifts where day='2026-10-31' and name='Sober Shifts')
      is distinct from interval '25 hours' then
    raise exception 'Sober shifts did not retain the 5 PM local handoff across DST';
  end if;
end $$;
insert into public.push_subscriptions(member_id,endpoint,keys)
values ('20000000-0000-4000-8000-000000000001','https://fcm.googleapis.com/test-shift','{}');

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true),
  set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","aal":"aal1"}',true);
do $$
begin
  if exists(select 1 from public.shift_assignments) or exists(select 1 from public.chapter_my_shifts()) then
    raise exception 'Someone else''s roster assignments leaked';
  end if;
  if not exists(select 1 from public.chapter_home_shifts() where name='Test Shift' and contacts @> '[{"phone":"+12025550142"}]')
    or not exists(select 1 from public.chapter_home_shifts() where name='Test Shift' and starts_at>now() and contacts is null)
    or exists(select 1 from public.chapter_home_shifts() where starts_at>now() and contacts is not null) then
    raise exception 'Home contacts were not limited to the current shift';
  end if;
  begin
    perform public.chapter_update_shift_roster(current_setting('lca.test.shift_schedule')::uuid,1,'[]','{}',true);
    raise exception 'A member reset a roster';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.chapter_delete_shift_schedule(current_setting('lca.test.shift_schedule')::uuid,1);
    raise exception 'A member deleted a schedule';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role chapter_worker;
select private.worker_shift_tick();
select private.worker_shift_tick();
reset role;
do $$
begin
  if (select count(*) from public.notifications where source_key like 'shift:%'
      and member_id='20000000-0000-4000-8000-000000000001' and title='Test Shift: Driver, Monitor at 12:00 AM') <> 1
    or (select count(*) from public.job_queue j join public.notifications n on n.id::text=j.payload->>'notification'
      where n.source_key like 'shift:%') <> 1 then
    raise exception 'Day-of reminders were missing, sent early, or duplicated';
  end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true),
  set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
select public.chapter_save_shift_days(current_setting('lca.test.shift_schedule')::uuid,1,
  jsonb_build_array(jsonb_build_object('day',(now() at time zone 'America/Chicago')::date,'status','published',
    'required','[null,null]'::jsonb,'members','[["20000000-0000-4000-8000-000000000002"],[]]'::jsonb)));
reset role;
set local role chapter_worker;
select private.worker_shift_tick();
do $$
begin
  if exists(select 1 from private.worker_claim(25) where shift_reminder and endpoint is not null) then
    raise exception 'A replaced assignee still had a deliverable push';
  end if;
end $$;
reset role;
do $$
begin
  if not exists(select 1 from public.notifications where source_key like 'shift:%'
    and member_id='20000000-0000-4000-8000-000000000002' and title='Test Shift: Driver at 12:00 AM') then
    raise exception 'The same-day replacement did not receive a reminder';
  end if;
end $$;

set local role authenticated;
do $$
declare
  schedule uuid := current_setting('lca.test.shift_schedule')::uuid;
  tomorrow date := (now() at time zone 'America/Chicago')::date+1;
  other_year date := date_trunc('year',now())::date-1;
  removed_shift uuid := (select id from public.shift_days where schedule_id=schedule and day=tomorrow);
begin
  perform public.chapter_update_shift_roster(schedule,2,
    jsonb_build_array(jsonb_build_object('day',other_year,'status','draft','required','[null,null]'::jsonb,
      'members','[[],[]]'::jsonb)),array[tomorrow],false);
  if exists(select 1 from public.shift_days where id=removed_shift)
    or exists(select 1 from public.shift_assignments where shift_id=removed_shift)
    or not exists(select 1 from public.shift_days where schedule_id=schedule and day=other_year) then
    raise exception 'Single-date removal and addition did not save together';
  end if;
  begin
    perform public.chapter_update_shift_roster(schedule,2,'[]','{}',true);
    raise exception 'A stale reset was accepted';
  exception when serialization_failure then null;
  end;
  perform public.chapter_update_shift_roster(schedule,3,'[]','{}',true);
  if exists(select 1 from public.shift_days where schedule_id=schedule)
    or not exists(select 1 from public.shift_days d join public.shift_schedules s on s.id=d.schedule_id where s.name='Sober Shifts')
    or not exists(select 1 from public.shift_schedules where id=schedule and reminder_time='00:00')
    or exists(select 1 from public.chapter_home_shifts() where name='Test Shift') then
    raise exception 'Reset did not clear only the selected schedule dates and coverage';
  end if;
end $$;
reset role;

set local role authenticated;
select public.chapter_save_shift_days(current_setting('lca.test.shift_schedule')::uuid,4,
  jsonb_build_array(jsonb_build_object('day',(now() at time zone 'America/Chicago')::date,'status','published',
    'required','[null,null]'::jsonb,'members','[["20000000-0000-4000-8000-000000000001"],[]]'::jsonb)));
select set_config('lca.test.delete_shift_id',(select d.id::text from public.shift_days d
  where d.schedule_id=current_setting('lca.test.shift_schedule')::uuid),true);
reset role;
set local role chapter_worker;
select private.worker_shift_tick();
reset role;
do $$
begin
  if not exists(select 1 from public.job_queue j join public.notifications n on n.id::text=j.payload->>'notification'
    where n.source_key='shift:'||current_setting('lca.test.delete_shift_id') and j.finished_at is null) then
    raise exception 'Deletion fixture did not queue a reminder';
  end if;
end $$;

set local role authenticated;
do $$
declare schedule uuid := current_setting('lca.test.shift_schedule')::uuid;
begin
  begin
    perform public.chapter_delete_shift_schedule(schedule,4);
    raise exception 'A stale schedule deletion succeeded';
  exception when serialization_failure then null;
  end;
  perform public.chapter_delete_shift_schedule(schedule,5);
  if exists(select 1 from public.shift_schedules where id=schedule)
    or exists(select 1 from public.shift_days where schedule_id=schedule)
    or exists(select 1 from public.shift_assignments where shift_id=current_setting('lca.test.delete_shift_id')::uuid)
    or exists(select 1 from public.chapter_home_shifts() where name='Test Shift')
    or not exists(select 1 from public.shift_schedules where name='Sober Shifts') then
    raise exception 'Schedule deletion did not remove exactly the selected schedule and its roster';
  end if;
end $$;
reset role;
set local role chapter_worker;
do $$
begin
  if exists(select 1 from private.worker_claim(25) where shift_reminder and endpoint is not null) then
    raise exception 'A deleted schedule still had a deliverable push';
  end if;
end $$;
reset role;

update public.members set status='suspended' where id='20000000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true),
  set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","aal":"aal1"}',true);
do $$
begin
  if private.actor() is not null or exists(select 1 from public.events) then raise exception 'Suspended member retained access'; end if;
end
$$;
reset role;

-- Remove a suspended member with chapter history and an outstanding invitation.
update public.announcements set author_id='20000000-0000-4000-8000-000000000002'
  where id=current_setting('lca.test.news')::uuid;
insert into public.form_assignments values
  (current_setting('lca.test.form')::uuid,'20000000-0000-4000-8000-000000000002');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true),
  set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$
begin
  begin
    perform public.chapter_remove_member('20000000-0000-4000-8000-000000000001');
    raise exception 'Administrator removed their own membership' using errcode='ZZ001';
  exception when raise_exception then
    if sqlerrm <> 'You cannot remove your own membership.' then raise; end if;
  end;
  perform public.chapter_edit_member_profile('20000000-0000-4000-8000-000000000002',' Renamed member ','+12025550112');
  if not exists(select 1 from public.members m join public.member_phones p on p.member_id=m.id
    where m.id='20000000-0000-4000-8000-000000000002' and m.display_name='Renamed member' and p.phone='+12025550112') then
    raise exception 'Administrator could not update a suspended member profile';
  end if;
  perform public.chapter_invite('member@example.org','member');
  perform public.chapter_remove_member('20000000-0000-4000-8000-000000000002');
  if exists(select 1 from public.chapter_pending_invitations() where email='member@example.org') then
    raise exception 'An outstanding invitation survived removal';
  end if;
end
$$;
reset role;
do $$
declare removed_id constant uuid := '20000000-0000-4000-8000-000000000002';
begin
  if exists(select 1 from public.members where id=removed_id)
    or exists(select 1 from public.member_contacts where member_id=removed_id)
    or exists(select 1 from public.member_phones where member_id=removed_id)
    or exists(select 1 from public.member_roles where member_id=removed_id)
    or exists(select 1 from public.duty_schedules where member_id=removed_id)
    or exists(select 1 from public.form_assignments where member_id=removed_id) then
    raise exception 'Member or dependent access data survived removal';
  end if;
  if not exists(select 1 from public.audit_events where action='member.removed' and target_id=removed_id)
    or not exists(select 1 from public.announcements where id=current_setting('lca.test.news')::uuid and author_id is null)
    or not exists(select 1 from public.form_responses where campaign_id=current_setting('lca.test.form')::uuid
      and member_id is null and status='submitted') then
    raise exception 'Removal lost chapter history';
  end if;
end
$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true),
  set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","aal":"aal1"}',true);
do $$
begin
  if exists(select 1 from public.form_campaigns where id=current_setting('lca.test.form')::uuid) then
    raise exception 'Removing the last assignee exposed the campaign';
  end if;
  begin
    perform public.chapter_remove_member('20000000-0000-4000-8000-000000000001');
    raise exception 'Member called the admin removal action';
  exception when insufficient_privilege then null;
  end;
end
$$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true),
  set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","aal":"aal1"}',true);
do $$
begin
  if public.my_account() is not null or exists(select 1 from public.events) then
    raise exception 'Removed member retained access';
  end if;
end
$$;
reset role;
rollback;

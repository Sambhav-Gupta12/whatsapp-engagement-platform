begin;
insert into public.customers(id,phone_e164,display_name,is_test) values
 ('bb000000-0000-4000-8000-0000000000b1','+15550000201','Engagement Test',true),
 ('bb000000-0000-4000-8000-0000000000b2','+15550000202','Other Test',true);
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
 values ('bb000000-0000-4000-8000-0000000000b1','granted','test','fixture',now());
insert into public.conversations(id,customer_id,business_phone_number_id) values
 ('cc000000-0000-4000-8000-0000000000b1','bb000000-0000-4000-8000-0000000000b1','123456'),
 ('cc000000-0000-4000-8000-0000000000b2','bb000000-0000-4000-8000-0000000000b2','123456');

-- Default-off does not enqueue, while an enabled inbound insert is atomic.
insert into public.messages(conversation_id,customer_id,direction,sender_type,message_type,status,
 provider_message_id,provider_occurred_at,body,created_at) values
 ('cc000000-0000-4000-8000-0000000000b1','bb000000-0000-4000-8000-0000000000b1',
 'inbound','customer','text','received','disabled-message',now(),'Hello',now()-interval '2 minutes');
do $$ begin
 if exists(select 1 from public.jobs where type='engagement_process') then
   raise exception 'disabled mode enqueued'; end if;
end $$;
select set_config('app.engagement_auto_process','on',true);
insert into public.messages(conversation_id,customer_id,direction,sender_type,message_type,status,
 provider_message_id,provider_occurred_at,body,created_at) values
 ('cc000000-0000-4000-8000-0000000000b1','bb000000-0000-4000-8000-0000000000b1',
 'inbound','customer','text','received','enabled-message',now()+interval '1 second','Price?',now()-interval '1 minute');
do $$ begin
 if (select count(*) from public.jobs where type='engagement_process')<>1 then
   raise exception 'enabled inbound did not enqueue exactly once'; end if;
 if not exists(select 1 from public.jobs j join public.messages m
   on m.id=j.engagement_source_message_id and m.conversation_id=j.engagement_conversation_id
   and m.customer_id=j.engagement_customer_id
   where m.provider_message_id='enabled-message') then
   raise exception 'job source provenance missing'; end if;
 begin
   insert into public.messages(conversation_id,customer_id,direction,sender_type,message_type,status,
    provider_message_id,provider_occurred_at,body) values
    ('cc000000-0000-4000-8000-0000000000b1','bb000000-0000-4000-8000-0000000000b2',
     'inbound','customer','text','received','bad-message',now(),'Bad');
   raise exception 'cross-customer message accepted';
 exception when foreign_key_violation or check_violation then null; end;
 if exists(select 1 from public.jobs where idempotency_key like 'engagement-process:%'
   and engagement_customer_id='bb000000-0000-4000-8000-0000000000b2') then
   raise exception 'failed message left job'; end if;
end $$;
insert into public.messages(conversation_id,customer_id,direction,sender_type,message_type,status,
 provider_message_id,provider_occurred_at,body) values
 ('cc000000-0000-4000-8000-0000000000b1','bb000000-0000-4000-8000-0000000000b1',
 'inbound','customer','text','received','enabled-message',now(),'Duplicate')
 on conflict(provider_message_id) do nothing;
do $$ begin
 if (select count(*) from public.jobs where type='engagement_process')<>1 then
   raise exception 'duplicate provider message enqueued'; end if;
end $$;

do $$ declare v_job jsonb; v_token uuid;
begin
 v_job:=public.claim_engagement_process_job(180);
 if v_job is null or public.claim_engagement_process_job(180) is not null then
   raise exception 'claim isolation failed: %, %',v_job,
     (select jsonb_agg(jsonb_build_object('type',type,'status',status,'run_at',run_at,'lease_expires_at',lease_expires_at)) from public.jobs); end if;
 if public.prepare_engagement_process_job((v_job->>'job_id')::uuid,
   (v_job->>'lease_token')::uuid)<>'process' then raise exception 'prepare failed'; end if;
 v_token:=(v_job->>'lease_token')::uuid;
 begin
   perform public.renew_engagement_process_lease((v_job->>'job_id')::uuid,gen_random_uuid(),180);
   raise exception 'stale lease accepted';
 exception when sqlstate 'P0002' then null; end;
 perform public.fail_engagement_process_job((v_job->>'job_id')::uuid,v_token,'TRANSIENT',false);
 update public.jobs set run_at=now()-interval '1 second' where id=(v_job->>'job_id')::uuid;
 v_job:=public.claim_engagement_process_job(180);
 if v_job is null then raise exception 'retry not claimed'; end if;
 perform public.renew_engagement_process_lease((v_job->>'job_id')::uuid,(v_job->>'lease_token')::uuid,180);
 update public.jobs set lease_expires_at=now()-interval '1 second' where id=(v_job->>'job_id')::uuid;
 v_job:=public.claim_engagement_process_job(180);
 if v_job is null then raise exception 'expired lease not recovered'; end if;
end $$;

-- New inbound supersedes a running predecessor at apply time, and queued work
-- from the same conversation is coalesced by the insertion trigger.
insert into public.messages(conversation_id,customer_id,direction,sender_type,message_type,status,
 provider_message_id,provider_occurred_at,body,created_at) values
 ('cc000000-0000-4000-8000-0000000000b1','bb000000-0000-4000-8000-0000000000b1',
 'inbound','customer','text','received','newer-message',now()+interval '2 seconds','Any update?',now());
do $$ declare v_running public.jobs%rowtype; v_new public.jobs%rowtype;
begin
 select * into v_running from public.jobs where engagement_source_message_id=
   (select id from public.messages where provider_message_id='enabled-message');
 if public.prepare_engagement_process_job(v_running.id,v_running.lease_token)<>'superseded' then
   raise exception 'running predecessor not superseded'; end if;
 select * into v_new from public.jobs where engagement_source_message_id=
   (select id from public.messages where provider_message_id='newer-message');
 if v_new.status<>'queued' then raise exception 'newest job missing'; end if;
end $$;

-- Worker applies one decision without the public manual API. A crash between
-- decision commit and job completion is recognized by prepare on lease recovery.
do $$ declare v_job jsonb; v_version bigint; v_result jsonb; v_source uuid;
begin
 v_job:=public.claim_engagement_process_job(180);
 v_source:=(v_job->>'source_message_id')::uuid;
 if v_source<>(select id from public.messages where provider_message_id='newer-message') then
   raise exception 'newest message not claimed'; end if;
 select version into v_version from public.conversations
   where id='cc000000-0000-4000-8000-0000000000b1';
 v_result:=public.apply_engagement_decision_for_job(
   (v_job->>'job_id')::uuid,(v_job->>'lease_token')::uuid,
   'cc000000-0000-4000-8000-0000000000b1',v_source,v_version,
   'none',array['TEST_DECISION'],null,null,null,'mock',null);
 if v_result is null or (select count(*) from public.engagement_decisions
   where source_message_id=v_source)<>1 then raise exception 'automatic decision missing'; end if;
 update public.jobs set lease_expires_at=now()-interval '1 second'
   where id=(v_job->>'job_id')::uuid;
 v_job:=public.claim_engagement_process_job(180);
 if public.prepare_engagement_process_job((v_job->>'job_id')::uuid,
   (v_job->>'lease_token')::uuid)<>'already_decided' then
   raise exception 'crash replay duplicated decision'; end if;
end $$;

-- Opt-out restriction precedes job visibility and remains effective.
insert into public.webhook_events(dedupe_key,event_type,payload) values
 ('in:stop-message','inbound','{"restriction":"global_opt_out"}');
insert into public.messages(conversation_id,customer_id,direction,sender_type,message_type,status,
 provider_message_id,provider_occurred_at,body,created_at) values
 ('cc000000-0000-4000-8000-0000000000b1','bb000000-0000-4000-8000-0000000000b1',
 'inbound','customer','text','received','stop-message',now()+interval '3 seconds','Please stop messaging me',now()+interval '1 second');
do $$ begin
 if not exists(select 1 from public.communication_consent_events e
   join public.messages m on m.id=e.source_message_id
   where m.provider_message_id='stop-message' and e.decision='revoked') then
   raise exception 'opt-out not durable'; end if;
 if not exists(select 1 from public.jobs j join public.messages m
   on m.id=j.engagement_source_message_id
   where m.provider_message_id='stop-message' and j.status='queued') then
   raise exception 'opt-out job missing'; end if;
end $$;

-- Exercise the durable webhook queue and wrapper flag, including replay.
do $$ declare v_event jsonb; v_job jsonb; v_time text;
begin
 v_time:=(extract(epoch from now())::bigint)::text;
 v_event:=jsonb_build_object('key','in:webhook-off-b','type','inbound',
   'message_id','webhook-off-b','phone_number_id','123456','from','15550000202',
   'timestamp',v_time,'message_type','text','body','Hello');
 if public.enqueue_whatsapp_events(jsonb_build_array(v_event))<>1 then
   raise exception 'off webhook enqueue failed'; end if;
 v_job:=public.claim_whatsapp_job(30);
 perform public.complete_whatsapp_job_with_engagement((v_job->>'job_id')::uuid,
   (v_job->>'lease_token')::uuid,false);
 if exists(select 1 from public.jobs j join public.messages m
   on m.id=j.engagement_source_message_id where m.provider_message_id='webhook-off-b') then
   raise exception 'disabled webhook created engagement job'; end if;
 update public.messages set created_at=now()-interval '1 minute'
   where provider_message_id='webhook-off-b';
 v_event:=jsonb_build_object('key','in:webhook-on-b','type','inbound',
   'message_id','webhook-on-b','phone_number_id','123456','from','15550000202',
   'timestamp',v_time,'message_type','text','body','Hello again');
 if public.enqueue_whatsapp_events(jsonb_build_array(v_event))<>1 or
   public.enqueue_whatsapp_events(jsonb_build_array(v_event))<>0 then
   raise exception 'on webhook deduplication failed'; end if;
 v_job:=public.claim_whatsapp_job(30);
 perform public.complete_whatsapp_job_with_engagement((v_job->>'job_id')::uuid,
   (v_job->>'lease_token')::uuid,true);
 if (select count(*) from public.jobs j join public.messages m
   on m.id=j.engagement_source_message_id where m.provider_message_id='webhook-on-b')<>1 then
   raise exception 'enabled webhook did not create one job'; end if;
 insert into public.messages(conversation_id,customer_id,direction,sender_type,
   message_type,status,provider_message_id,send_key,body) values
   ('cc000000-0000-4000-8000-0000000000b2','bb000000-0000-4000-8000-0000000000b2',
    'outbound','system','text','sent','status-target-b','status-target-key','Test');
 v_event:=jsonb_build_object('key','status:status-target-b:read','type','status',
   'message_id','status-target-b','timestamp',v_time,'status','read');
 perform public.enqueue_whatsapp_events(jsonb_build_array(v_event));
 v_job:=public.claim_whatsapp_job(30);
 perform public.complete_whatsapp_job_with_engagement((v_job->>'job_id')::uuid,
   (v_job->>'lease_token')::uuid,true);
 if (select count(*) from public.jobs where type='engagement_process')<>4 then
   raise exception 'status event created engagement job'; end if;
 if not exists(select 1 from public.messages where provider_message_id='status-target-b'
   and status='read') then raise exception 'status event not applied'; end if;
end $$;
do $$ declare v_job jsonb; v_id uuid; v_attempt integer;
begin
 update public.jobs set status='cancelled',finished_at=now(),last_error_code='TEST_CLEANUP'
   where type='engagement_process' and status='queued'
     and engagement_source_message_id=(select id from public.messages
       where provider_message_id='stop-message');
 select j.id into v_id from public.jobs j join public.messages m
   on m.id=j.engagement_source_message_id where m.provider_message_id='webhook-on-b';
 for v_attempt in 1..5 loop
   v_job:=public.claim_engagement_process_job(180);
   if v_job is null or (v_job->>'job_id')::uuid<>v_id then
     raise exception 'unexpected retry claim: %, %',v_job,
       (select jsonb_agg(jsonb_build_object('id',id,'status',status,'run_at',run_at))
         from public.jobs where type='engagement_process'); end if;
   perform public.fail_engagement_process_job(v_id,(v_job->>'lease_token')::uuid,
     'TRANSIENT',false);
   if v_attempt<5 then update public.jobs set run_at=now()-interval '1 second'
     where id=v_id; end if;
 end loop;
 if not exists(select 1 from public.jobs where id=v_id and status='failed'
   and attempts=5 and last_error_code='TRANSIENT') then
   raise exception 'retry exhaustion not terminal'; end if;
 if public.claim_engagement_process_job(180) is not null then
   raise exception 'terminal job reclaimed'; end if;
end $$;
set local role authenticated;
do $$ begin
 begin
   perform public.claim_engagement_process_job(180);
   raise exception 'authenticated caller claimed an internal job';
 exception when insufficient_privilege then null; end;
 begin
   perform public.apply_engagement_decision_for_job(
     gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),0,
     'none',array['TEST'],null,null,null,'mock',null);
   raise exception 'authenticated caller applied an internal decision';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;

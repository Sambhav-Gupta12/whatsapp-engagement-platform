begin;
insert into auth.users(id,email) values
 ('aa000000-0000-4000-8000-0000000000a1','admin@example.invalid'),
 ('aa000000-0000-4000-8000-0000000000a2','agent@example.invalid');
insert into public.staff_profiles(user_id,display_name,role) values
 ('aa000000-0000-4000-8000-0000000000a1','Fictional Admin','admin'),
 ('aa000000-0000-4000-8000-0000000000a2','Fictional Agent','agent');
insert into public.customers(id,phone_e164,display_name,is_test) values
 ('bb000000-0000-4000-8000-0000000000a1','+15550000101','Global Customer',true),
 ('bb000000-0000-4000-8000-0000000000a2','+15550000102','Marketing Customer',true),
 ('bb000000-0000-4000-8000-0000000000a3','+15550000103','Hold Customer',true),
 ('bb000000-0000-4000-8000-0000000000a4','+15550000104','Support Customer',true),
 ('bb000000-0000-4000-8000-0000000000a5','+15550000105','Late Hold Customer',true);
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at) values
 ('bb000000-0000-4000-8000-0000000000a1','granted','test','grant-global',now()-interval '1 day'),
 ('bb000000-0000-4000-8000-0000000000a2','granted','test','grant-marketing',now()-interval '1 day'),
 ('bb000000-0000-4000-8000-0000000000a3','granted','test','grant-hold',now()-interval '1 day'),
 ('bb000000-0000-4000-8000-0000000000a4','granted','test','grant-support',now()-interval '1 day'),
 ('bb000000-0000-4000-8000-0000000000a5','granted','test','grant-late',now()-interval '1 day');
insert into public.conversations(id,customer_id,business_phone_number_id) values
 ('cc000000-0000-4000-8000-0000000000a1','bb000000-0000-4000-8000-0000000000a1','123456'),
 ('cc000000-0000-4000-8000-0000000000a2','bb000000-0000-4000-8000-0000000000a2','123456'),
 ('cc000000-0000-4000-8000-0000000000a3','bb000000-0000-4000-8000-0000000000a3','123456'),
 ('cc000000-0000-4000-8000-0000000000a4','bb000000-0000-4000-8000-0000000000a4','123456'),
 ('cc000000-0000-4000-8000-0000000000a5','bb000000-0000-4000-8000-0000000000a5','123456');
insert into public.whatsapp_templates(id,business_account_id,provider_template_id,name,language_code,
 category,approval_status,components,synced_at) values
 ('dd000000-0000-4000-8000-0000000000a1','business-1','provider-marketing','promo','en','marketing','approved','[]',now()),
 ('dd000000-0000-4000-8000-0000000000a2','business-1','provider-utility','support','en','utility','approved','[]',now());

-- A signed server event is represented by the durable normalized event row.
-- The trigger must apply the restriction in the same transaction as the message.
insert into public.webhook_events(dedupe_key,event_type,payload) values
 ('in:opt-global','inbound','{"restriction":"global_opt_out"}'),
 ('in:opt-marketing','inbound','{"restriction":"marketing_opt_out"}'),
 ('in:opt-hold','inbound','{"restriction":"marketing_hold"}');
insert into public.messages(conversation_id,customer_id,direction,sender_type,message_type,status,
 provider_message_id,provider_occurred_at,body) values
 ('cc000000-0000-4000-8000-0000000000a1','bb000000-0000-4000-8000-0000000000a1',
  'inbound','customer','text','received','opt-global',now()-interval '1 minute','Please stop messaging me'),
 ('cc000000-0000-4000-8000-0000000000a2','bb000000-0000-4000-8000-0000000000a2',
  'inbound','customer','text','received','opt-marketing',now()-interval '1 minute','Stop sending promotional offers'),
 ('cc000000-0000-4000-8000-0000000000a3','bb000000-0000-4000-8000-0000000000a3',
  'inbound','customer','text','received','opt-hold',now()-interval '1 minute','Too many messages');

do $$ declare v_message uuid; v_restriction uuid; v_result jsonb;
begin
  select id into v_message from public.messages where provider_message_id='opt-global';
  if (select count(*) from public.communication_consent_events
    where customer_id='bb000000-0000-4000-8000-0000000000a1')<>2 then
    raise exception 'global consent history changed'; end if;
  if not exists(select 1 from public.communication_consent_events
    where source_message_id=v_message and customer_id='bb000000-0000-4000-8000-0000000000a1'
      and decision='revoked' and evidence_reference='opt-global') then
    raise exception 'global source evidence missing'; end if;
  if not exists(select 1 from public.customer_marketing_restrictions
    where customer_id='bb000000-0000-4000-8000-0000000000a2'
      and source_message_id=(select id from public.messages where provider_message_id='opt-marketing')
      and kind='opt_out' and status='active') then raise exception 'marketing opt-out missing'; end if;
  if not exists(select 1 from public.customer_marketing_restrictions
    where customer_id='bb000000-0000-4000-8000-0000000000a3'
      and kind='hold' and status='active') then raise exception 'marketing hold missing'; end if;
  begin
    perform public.reserve_whatsapp_message('bb000000-0000-4000-8000-0000000000a1',
      '123456','dd000000-0000-4000-8000-0000000000a1',null,
      'global-direct-key','aa000000-0000-4000-8000-0000000000a1','mock','global');
    raise exception 'revoked direct send accepted';
  exception when sqlstate 'P0001' then null; end;
  begin
    perform public.reserve_conversation_reply('cc000000-0000-4000-8000-0000000000a1',
      'aa000000-0000-4000-8000-0000000000a1','Hello','global-reply-key','mock',
      'global-reply','123456');
    raise exception 'revoked manual reply accepted';
  exception when sqlstate 'P0001' then null; end;
  begin
    perform public.reserve_whatsapp_message('bb000000-0000-4000-8000-0000000000a2',
      '123456','dd000000-0000-4000-8000-0000000000a1',null,
      'marketing-direct-key','aa000000-0000-4000-8000-0000000000a1','mock','marketing');
    raise exception 'restricted marketing template accepted';
  exception when sqlstate 'P0001' then null; end;
  begin
    perform public.reserve_whatsapp_message('bb000000-0000-4000-8000-0000000000a3',
      '123456','dd000000-0000-4000-8000-0000000000a1',null,
      'hold-direct-key','aa000000-0000-4000-8000-0000000000a1','mock','hold');
    raise exception 'held marketing template accepted';
  exception when sqlstate 'P0001' then null; end;
  v_result:=public.reserve_whatsapp_message('bb000000-0000-4000-8000-0000000000a2',
    '123456','dd000000-0000-4000-8000-0000000000a2',null,
    'support-direct-key','aa000000-0000-4000-8000-0000000000a1','mock','support');
  if v_result->>'created'<>'true' then raise exception 'utility support blocked'; end if;
  v_result:=public.reserve_conversation_reply('cc000000-0000-4000-8000-0000000000a2',
    'aa000000-0000-4000-8000-0000000000a1','Support reply',
    'support-reply-key','mock','support-reply','123456');
  if v_result->>'created'<>'true' then raise exception 'manual support reply blocked'; end if;
  select id into v_restriction from public.customer_marketing_restrictions
    where customer_id='bb000000-0000-4000-8000-0000000000a3';
  begin
    perform public.resolve_customer_marketing_restriction(
      'bb000000-0000-4000-8000-0000000000a3',v_restriction,
      'aa000000-0000-4000-8000-0000000000a2','Agent cannot resolve');
    raise exception 'agent resolved hold';
  exception when sqlstate 'P0001' then null; end;
  perform public.resolve_customer_marketing_restriction(
    'bb000000-0000-4000-8000-0000000000a3',v_restriction,
    'aa000000-0000-4000-8000-0000000000a1','Reviewed customer request');
  if not exists(select 1 from public.customer_marketing_restrictions
    where id=v_restriction and status='resolved'
      and resolved_by='aa000000-0000-4000-8000-0000000000a1'
      and resolution_reason='Reviewed customer request') then
    raise exception 'resolution audit missing'; end if;
end $$;

insert into public.segments(id,name) values
 ('ee000000-0000-4000-8000-0000000000a2','Global revoked segment');
insert into public.segment_customers(segment_id,customer_id) values
 ('ee000000-0000-4000-8000-0000000000a2','bb000000-0000-4000-8000-0000000000a1');
do $$ declare v_campaign uuid; v_job jsonb; v_prepared jsonb;
begin
  v_campaign:=public.save_campaign_with_relevance(null,'Global revoked',
    'ee000000-0000-4000-8000-0000000000a2',
    'dd000000-0000-4000-8000-0000000000a1','{}'::jsonb,
    'aa000000-0000-4000-8000-0000000000a1',null);
  perform public.schedule_campaign(v_campaign,now()+interval '1 minute','123456','business-1','mock');
  update public.jobs set run_at=now()-interval '1 second'
    where type='campaign_send' and payload->>'recipient_id' in
      (select id::text from public.campaign_recipients where campaign_id=v_campaign);
  v_job:=public.claim_campaign_job(60);
  v_prepared:=public.prepare_campaign_send_with_restrictions(
    (v_job->>'job_id')::uuid,(v_job->>'lease_token')::uuid,1000,0);
  if v_prepared->>'reason'<>'CONSENT_REQUIRED' then
    raise exception 'revoked campaign dispatched: %',v_prepared; end if;
end $$;
set local role authenticated;
do $$ begin
  begin
    perform count(*) from public.customer_marketing_restrictions;
    raise exception 'authenticated role read marketing restrictions';
  exception when insufficient_privilege then null; end;
  begin
    perform public.resolve_customer_marketing_restriction(
      'bb000000-0000-4000-8000-0000000000a2',
      '00000000-0000-4000-8000-000000000001',
      'aa000000-0000-4000-8000-0000000000a1','Unauthorized call');
    raise exception 'authenticated role executed resolution';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Exercise the normal webhook queue path rather than only the message trigger.
insert into public.messages(conversation_id,customer_id,direction,sender_type,message_type,status,
 provider_message_id,provider_occurred_at,body) values
 ('cc000000-0000-4000-8000-0000000000a4','bb000000-0000-4000-8000-0000000000a4',
  'inbound','customer','text','received','before-optout',now()-interval '2 minutes','Follow up tomorrow');
insert into public.follow_ups(id,customer_id,reason,due_at,engagement_source_message_id,
 engagement_template_id,engagement_phone_number_id,engagement_context) values
 ('ff000000-0000-4000-8000-0000000000a4','bb000000-0000-4000-8000-0000000000a4',
  'ENGAGEMENT_FOLLOW_UP',now()+interval '1 hour',
  (select id from public.messages where provider_message_id='before-optout'),
  'dd000000-0000-4000-8000-0000000000a2','123456','your enquiry');
insert into public.jobs(type,idempotency_key,payload,follow_up_id,run_at,max_attempts)
 values('engagement_follow_up','pending-before-optout','{"mode":"mock"}',
  'ff000000-0000-4000-8000-0000000000a4',now()+interval '1 hour',5);
do $$ declare v_job jsonb; v_time text; v_event jsonb;
begin
  v_time:=(extract(epoch from now())::bigint)::text;
  v_event:=jsonb_build_object(
    'key','in:webhook-global','type','inbound','message_id','webhook-global',
    'phone_number_id','123456','from','15550000104','timestamp',v_time,
    'message_type','text','body','STOP','restriction','global_opt_out');
  if public.enqueue_whatsapp_events(jsonb_build_array(v_event))<>1 or
    public.enqueue_whatsapp_events(jsonb_build_array(v_event))<>0 then
    raise exception 'webhook event replay was not deduplicated'; end if;
  v_job:=public.claim_whatsapp_job(30);
  perform public.complete_whatsapp_job((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid);
  if not exists(select 1 from public.communication_consent_events e
    join public.messages m on m.id=e.source_message_id and m.customer_id=e.customer_id
    where m.provider_message_id='webhook-global' and e.decision='revoked') then
    raise exception 'queued webhook did not atomically link revocation'; end if;
  if (select count(*) from public.communication_consent_events
    where customer_id='bb000000-0000-4000-8000-0000000000a4' and decision='revoked')<>1 then
    raise exception 'exact keyword webhook duplicated revocation'; end if;
  if not exists(select 1 from public.follow_ups
    where id='ff000000-0000-4000-8000-0000000000a4' and status='cancelled')
    or not exists(select 1 from public.jobs
      where follow_up_id='ff000000-0000-4000-8000-0000000000a4' and status='cancelled') then
    raise exception 'pending follow-up survived opt-out'; end if;
end $$;

-- Duplicate provider message and later ordinary interest cannot clear restrictions.
insert into public.messages(conversation_id,customer_id,direction,sender_type,message_type,status,
 provider_message_id,provider_occurred_at,body) values
 ('cc000000-0000-4000-8000-0000000000a1','bb000000-0000-4000-8000-0000000000a1',
  'inbound','customer','text','received','opt-global',now(),'Please stop messaging me')
 on conflict(provider_message_id) do nothing;
insert into public.messages(conversation_id,customer_id,direction,sender_type,message_type,status,
 provider_message_id,provider_occurred_at,body) values
 ('cc000000-0000-4000-8000-0000000000a1','bb000000-0000-4000-8000-0000000000a1',
  'inbound','customer','text','received','later-interest',now(),'I want to buy a chair');
insert into public.messages(conversation_id,customer_id,direction,sender_type,message_type,status,
 provider_message_id,provider_occurred_at,body) values
 ('cc000000-0000-4000-8000-0000000000a1','bb000000-0000-4000-8000-0000000000a1',
  'inbound','customer','text','received','delayed-interest',now()-interval '2 hours','What is the price?'),
 ('cc000000-0000-4000-8000-0000000000a2','bb000000-0000-4000-8000-0000000000a2',
  'inbound','customer','text','received','marketing-interest',now(),'I want to buy a chair');
do $$ begin
 if (select count(*) from public.communication_consent_events
   where customer_id='bb000000-0000-4000-8000-0000000000a1' and decision='revoked')<>1
   then raise exception 'duplicate revocation'; end if;
 if (select decision from public.communication_consent_events
   where customer_id='bb000000-0000-4000-8000-0000000000a1'
   order by occurred_at desc,id desc limit 1)<>'revoked'
   then raise exception 'ordinary interest restored consent'; end if;
 if not exists(select 1 from public.customer_marketing_restrictions
   where customer_id='bb000000-0000-4000-8000-0000000000a2' and status='active')
   then raise exception 'ordinary interest cleared marketing restriction'; end if;
end $$;

-- Cross-customer source evidence is constrained, and a failed statement leaves
-- neither a message nor a partial restriction.
do $$ begin
  begin
    insert into public.customer_marketing_restrictions(customer_id,source_message_id,kind,observed_at)
      values('bb000000-0000-4000-8000-0000000000a4',
        (select id from public.messages where provider_message_id='opt-global'),
        'hold',now());
    raise exception 'cross-customer evidence accepted';
  exception when foreign_key_violation then null; end;
  if exists(select 1 from public.customer_marketing_restrictions
    where customer_id='bb000000-0000-4000-8000-0000000000a4') then
    raise exception 'partial restriction persisted'; end if;
end $$;

insert into public.segments(id,name) values
 ('ee000000-0000-4000-8000-0000000000a1','Restricted segment');
insert into public.segment_customers(segment_id,customer_id) values
 ('ee000000-0000-4000-8000-0000000000a1','bb000000-0000-4000-8000-0000000000a2');
do $$ declare v_campaign uuid; v_preview jsonb; v_job jsonb; v_prepared jsonb;
begin
 v_campaign:=public.save_campaign_with_relevance(null,'Restriction test',
   'ee000000-0000-4000-8000-0000000000a1',
   'dd000000-0000-4000-8000-0000000000a1','{}'::jsonb,
   'aa000000-0000-4000-8000-0000000000a1',null);
 v_preview:=public.preview_campaign_with_restrictions(v_campaign,'mock',1000,0);
 if (v_preview->>'marketingRestrictedNow')::integer<>1 or
    (v_preview->>'eligibleNow')::integer<>0 then
    raise exception 'restricted preview wrong: %',v_preview; end if;
 perform public.schedule_campaign(v_campaign,now()+interval '1 minute','123456','business-1','mock');
 update public.jobs set run_at=now()-interval '1 second' where type='campaign_send';
 v_job:=public.claim_campaign_job(60);
 v_prepared:=public.prepare_campaign_send_with_restrictions(
   (v_job->>'job_id')::uuid,(v_job->>'lease_token')::uuid,1000,0);
 if v_prepared->>'reason'<>'MARKETING_RESTRICTED' then
   raise exception 'restricted campaign dispatched: %',v_prepared; end if;
end $$;

-- The audience was scheduled while eligible. A later hold must suppress dispatch.
insert into public.segments(id,name) values
 ('ee000000-0000-4000-8000-0000000000a5','Late hold segment');
insert into public.segment_customers(segment_id,customer_id) values
 ('ee000000-0000-4000-8000-0000000000a5','bb000000-0000-4000-8000-0000000000a5');
do $$ declare v_campaign uuid; v_job jsonb; v_prepared jsonb;
begin
  v_campaign:=public.save_campaign_with_relevance(null,'Late restriction',
    'ee000000-0000-4000-8000-0000000000a5',
    'dd000000-0000-4000-8000-0000000000a1','{}'::jsonb,
    'aa000000-0000-4000-8000-0000000000a1',null);
  perform public.schedule_campaign(v_campaign,now()+interval '1 minute','123456','business-1','mock');
  insert into public.webhook_events(dedupe_key,event_type,payload)
    values('in:late-hold','inbound','{"restriction":"marketing_hold"}');
  insert into public.messages(conversation_id,customer_id,direction,sender_type,message_type,status,
    provider_message_id,provider_occurred_at,body)
    values('cc000000-0000-4000-8000-0000000000a5',
      'bb000000-0000-4000-8000-0000000000a5',
      'inbound','customer','text','received','late-hold',now(),'Too many messages');
  update public.jobs set run_at=now()-interval '1 second'
    where type='campaign_send' and idempotency_key like 'campaign:%'
      and payload->>'recipient_id' in (select id::text from public.campaign_recipients
        where campaign_id=v_campaign);
  v_job:=public.claim_campaign_job(60);
  v_prepared:=public.prepare_campaign_send_with_restrictions(
    (v_job->>'job_id')::uuid,(v_job->>'lease_token')::uuid,1000,0);
  if v_prepared->>'reason'<>'MARKETING_RESTRICTED' then
    raise exception 'late hold did not suppress campaign: %',v_prepared; end if;
end $$;
rollback;

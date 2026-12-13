begin;
insert into auth.users(id,email) values
 ('aa000000-0000-4000-8000-000000000051','phase5-admin@example.invalid'),
 ('aa000000-0000-4000-8000-000000000052','phase5-agent@example.invalid');
insert into public.staff_profiles(user_id,display_name,role) values
 ('aa000000-0000-4000-8000-000000000051','Phase 5 Admin','admin'),
 ('aa000000-0000-4000-8000-000000000052','Phase 5 Agent','agent');
insert into public.customers(id,phone_e164,display_name,is_test) values
 ('10000000-0000-4000-8000-000000000051','+12025550051','Fictional Customer',true);
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
 values('10000000-0000-4000-8000-000000000051','granted','test','phase5-grant',now()-interval '1 hour');
insert into public.whatsapp_templates(id,business_account_id,provider_template_id,name,language_code,category,approval_status,components,synced_at)
 values('40000000-0000-4000-8000-000000000051','67890','provider-phase5','fictional_phase5',
 'en_US','marketing','approved','[]',now());
insert into public.segments(id,name) values
 ('20000000-0000-4000-8000-000000000051','Phase 5 segment');
insert into public.segment_customers(segment_id,customer_id) values
 ('20000000-0000-4000-8000-000000000051','10000000-0000-4000-8000-000000000051');

set local role service_role;
do $$
declare v_conversation uuid; v_version bigint; v_result jsonb; v_lead jsonb;
  v_lost jsonb; v_follow_up jsonb; v_campaign uuid; v_job jsonb;
begin
  insert into public.conversations(customer_id,business_phone_number_id)
    values('10000000-0000-4000-8000-000000000051','12345')
    returning id into v_conversation;
  insert into public.messages(conversation_id,customer_id,direction,sender_type,
    message_type,status,provider_message_id,provider_occurred_at,body)
    values(v_conversation,'10000000-0000-4000-8000-000000000051','inbound','customer',
      'text','received','phase5-in-1',now(),'Hello');
  select version into v_version from public.conversations where id=v_conversation;
  if v_version<>2 or (select unread_count from public.conversations where id=v_conversation)<>1 then
    raise exception 'Unread tracking failed'; end if;
  v_result:=public.change_conversation(v_conversation,'aa000000-0000-4000-8000-000000000051',
    v_version,'read',null);
  if (v_result->>'unread_count')::integer<>0 then raise exception 'Read acknowledgement failed'; end if;
  begin
    perform public.change_conversation(v_conversation,'aa000000-0000-4000-8000-000000000051',
      v_version,'status','closed');
    raise exception 'Stale update accepted';
  exception when sqlstate 'P0001' then null;
  end;
  v_version:=(v_result->>'version')::bigint;
  v_result:=public.change_conversation(v_conversation,'aa000000-0000-4000-8000-000000000051',
    v_version,'assign','aa000000-0000-4000-8000-000000000052');
  v_result:=public.change_conversation(v_conversation,'aa000000-0000-4000-8000-000000000052',
    (v_result->>'version')::bigint,'takeover',null,'Customer requested agent','Fictional summary');
  if v_result->>'automation_mode'<>'human' then raise exception 'Takeover failed'; end if;
  begin
    insert into public.messages(conversation_id,customer_id,template_id,direction,sender_type,
      message_type,status,send_key,send_fingerprint,send_mode)
      values(v_conversation,'10000000-0000-4000-8000-000000000051',
        '40000000-0000-4000-8000-000000000051','outbound','system',
        'template','queued','phase5-auto-block','test','mock');
    raise exception 'Automated message accepted during takeover';
  exception when sqlstate 'P0001' then null;
  end;
  v_campaign:=public.save_campaign(null,'Takeover campaign',
    '20000000-0000-4000-8000-000000000051',
    '40000000-0000-4000-8000-000000000051','{}'::jsonb,
    'aa000000-0000-4000-8000-000000000051');
  perform public.schedule_campaign(v_campaign,now(),'12345','67890','mock');
  v_job:=public.claim_campaign_job();
  v_result:=public.prepare_campaign_send_with_takeover((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid,1000,24);
  if v_result->>'reason'<>'HUMAN_TAKEOVER' then raise exception 'Campaign takeover gate failed'; end if;
  v_result:=public.reserve_conversation_reply(v_conversation,
    'aa000000-0000-4000-8000-000000000052','Human reply','phase5-reply-1',
    'mock','reply-fingerprint','12345');
  if (v_result->>'created')::boolean is distinct from true then raise exception 'Reply reservation failed'; end if;
  perform public.complete_whatsapp_send((v_result->>'id')::uuid,'mock-phase5-reply',null);
  select version into v_version from public.conversations where id=v_conversation;
  v_result:=public.change_conversation(v_conversation,'aa000000-0000-4000-8000-000000000052',
    v_version,'return',null);
  if v_result->>'automation_mode'<>'auto' then raise exception 'Return to automation failed'; end if;
  if exists(select 1 from public.conversation_handoffs where conversation_id=v_conversation
      and closed_at is null) then raise exception 'Handoff remained open'; end if;
  insert into public.messages(conversation_id,customer_id,template_id,direction,sender_type,
    message_type,status,send_key,send_fingerprint,send_mode)
    values(v_conversation,'10000000-0000-4000-8000-000000000051',
      '40000000-0000-4000-8000-000000000051','outbound','system',
      'template','queued','phase5-auto-after-return','test','mock');
  select version into v_version from public.conversations where id=v_conversation;
  v_result:=public.change_conversation(v_conversation,'aa000000-0000-4000-8000-000000000052',
    v_version,'status','closed');
  begin
    perform public.reserve_conversation_reply(v_conversation,
      'aa000000-0000-4000-8000-000000000052','Closed reply','phase5-reply-closed',
      'mock','closed-fingerprint','12345');
    raise exception 'Closed conversation accepted reply';
  exception when sqlstate 'P0001' then null;
  end;
  insert into public.messages(conversation_id,customer_id,direction,sender_type,
    message_type,status,provider_message_id,provider_occurred_at,body)
    values(v_conversation,'10000000-0000-4000-8000-000000000051','inbound','customer',
      'text','received','phase5-in-2',now(),'Again');
  if not exists(select 1 from public.conversations where id=v_conversation
    and status='open' and unread_count=1) then raise exception 'Inbound reopen failed'; end if;

  v_lead:=public.create_lead('10000000-0000-4000-8000-000000000051',null,
    'aa000000-0000-4000-8000-000000000052','high',
    'aa000000-0000-4000-8000-000000000052');
  v_lead:=public.change_lead((v_lead->>'id')::uuid,'aa000000-0000-4000-8000-000000000052',
    (v_lead->>'version')::bigint,'status','contacted');
  v_lead:=public.change_lead((v_lead->>'id')::uuid,'aa000000-0000-4000-8000-000000000052',
    (v_lead->>'version')::bigint,'status','qualified');
  begin
    perform public.change_lead((v_lead->>'id')::uuid,'aa000000-0000-4000-8000-000000000052',
      (v_lead->>'version')::bigint,'status','new');
    raise exception 'Invalid lead transition accepted';
  exception when sqlstate 'P0001' then null;
  end;
  v_lead:=public.change_lead((v_lead->>'id')::uuid,'aa000000-0000-4000-8000-000000000052',
    (v_lead->>'version')::bigint,'status','converted');
  if v_lead->>'converted_at' is null then raise exception 'Conversion not tracked'; end if;
  v_lost:=public.create_lead('10000000-0000-4000-8000-000000000051',null,
    'aa000000-0000-4000-8000-000000000052','low',
    'aa000000-0000-4000-8000-000000000052');
  v_lost:=public.change_lead((v_lost->>'id')::uuid,'aa000000-0000-4000-8000-000000000052',
    (v_lost->>'version')::bigint,'status','lost','Fictional lost reason');
  if v_lost->>'lost_at' is null or v_lost->>'lost_reason'<>'Fictional lost reason' then
    raise exception 'Lost lead not tracked'; end if;
  v_follow_up:=public.create_follow_up('10000000-0000-4000-8000-000000000051',
    (v_lead->>'id')::uuid,'aa000000-0000-4000-8000-000000000052',
    'Fictional follow-up',now()+interval '1 day','aa000000-0000-4000-8000-000000000052');
  v_follow_up:=public.change_follow_up((v_follow_up->>'id')::uuid,
    'aa000000-0000-4000-8000-000000000052',(v_follow_up->>'version')::bigint,
    'reschedule',now()+interval '2 days');
  v_follow_up:=public.change_follow_up((v_follow_up->>'id')::uuid,
    'aa000000-0000-4000-8000-000000000052',(v_follow_up->>'version')::bigint,
    'cancel');
  if v_follow_up->>'status'<>'cancelled' or v_follow_up->>'finished_at' is null then
    raise exception 'Follow-up cancellation failed'; end if;
  if (select count(*) from public.lead_activities where lead_id=(v_lead->>'id')::uuid)<6 then
    raise exception 'Lead activity timeline incomplete'; end if;
end $$;
rollback;

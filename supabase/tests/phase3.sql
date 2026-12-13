begin;
insert into auth.users(id,email) values
 ('aa000000-0000-4000-8000-000000000021','phase3-agent@example.invalid');
insert into public.staff_profiles(user_id,display_name,role)
 values('aa000000-0000-4000-8000-000000000021','Phase 3 Agent','agent');
insert into public.customers(id,phone_e164,display_name,is_test)
 values('10000000-0000-4000-8000-000000000021','+12025550121','Fictional WhatsApp Customer',true);
insert into public.whatsapp_templates(id,business_account_id,provider_template_id,name,language_code,category,approval_status,components,synced_at)
 values('20000000-0000-4000-8000-000000000021','67890','provider-template-1',
 'fictional_demo','en_US','utility','approved','[]',now());

set local role service_role;
do $$
declare v_reserved jsonb; v_job jsonb; v_event jsonb; v_count integer;
begin
  begin
    perform public.reserve_whatsapp_message('10000000-0000-4000-8000-000000000021',
      '12345','20000000-0000-4000-8000-000000000021',null,'phase3-first',
      'aa000000-0000-4000-8000-000000000021','mock','first');
    raise exception 'Send without consent accepted';
  exception when sqlstate 'P0001' then null;
  end;
  insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
  values('10000000-0000-4000-8000-000000000021','granted','test','fictional-grant',now()-interval '1 hour');
  begin
    perform public.reserve_whatsapp_message('10000000-0000-4000-8000-000000000021',
      '12345',null,'Hello','phase3-text-before-window',
      'aa000000-0000-4000-8000-000000000021','mock','before-window');
    raise exception 'Free text outside service window accepted';
  exception when sqlstate 'P0001' then null;
  end;
  v_reserved := public.reserve_whatsapp_message('10000000-0000-4000-8000-000000000021',
    '12345','20000000-0000-4000-8000-000000000021',null,'phase3-template',
    'aa000000-0000-4000-8000-000000000021','mock','template');
  if (v_reserved->>'created')::boolean is distinct from true then raise exception 'Template reservation failed'; end if;
  if (public.reserve_whatsapp_message('10000000-0000-4000-8000-000000000021',
    '12345','20000000-0000-4000-8000-000000000021',null,'phase3-template',
    'aa000000-0000-4000-8000-000000000021','mock','template')->>'created')::boolean is distinct from false then
      raise exception 'Idempotency failed';
  end if;
  begin
    perform public.reserve_whatsapp_message('10000000-0000-4000-8000-000000000021',
      '12345','20000000-0000-4000-8000-000000000021',null,'phase3-template',
      'aa000000-0000-4000-8000-000000000021','mock','changed-request');
    raise exception 'Conflicting idempotency key accepted';
  exception when sqlstate 'P0001' then null;
  end;
  perform public.complete_whatsapp_send((v_reserved->>'id')::uuid,'mock-outbound-1',null);

  v_event := jsonb_build_object('key','in:wamid-in-1','type','inbound',
    'message_id','wamid-in-1','phone_number_id','12345','from','12025550121',
    'timestamp',floor(extract(epoch from now()))::bigint::text,'message_type','text','body','Hello');
  v_count := public.enqueue_whatsapp_events(jsonb_build_array(v_event,v_event));
  if v_count<>1 then raise exception 'Webhook dedupe failed'; end if;
  v_job := public.claim_whatsapp_job();
  perform public.complete_whatsapp_job((v_job->>'job_id')::uuid,(v_job->>'lease_token')::uuid);
  if (select count(*) from public.messages where provider_message_id='wamid-in-1')<>1 then
    raise exception 'Inbound message missing or duplicated';
  end if;
  v_event := jsonb_build_object('key','in:wamid-new-customer','type','inbound',
    'message_id','wamid-new-customer','phone_number_id','12345','from','12025550122',
    'timestamp',floor(extract(epoch from now()))::bigint::text,'message_type','text','body','Hello');
  perform public.enqueue_whatsapp_events(jsonb_build_array(v_event));
  v_job := public.claim_whatsapp_job();
  perform public.complete_whatsapp_job((v_job->>'job_id')::uuid,(v_job->>'lease_token')::uuid);
  if not exists (select from public.customers where phone_e164='+12025550122') then
    raise exception 'Unknown inbound customer was not captured';
  end if;
  if exists (
    select from public.communication_consent_events ce
    join public.customers c on c.id=ce.customer_id
    where c.phone_e164='+12025550122'
  ) then raise exception 'Inbound customer unexpectedly gained consent'; end if;
  v_event := jsonb_build_object('key','in:wamid-stop','type','inbound',
    'message_id','wamid-stop','phone_number_id','12345','from','12025550122',
    'timestamp',floor(extract(epoch from now()))::bigint::text,'message_type','text','body','STOP');
  perform public.enqueue_whatsapp_events(jsonb_build_array(v_event));
  v_job := public.claim_whatsapp_job();
  perform public.complete_whatsapp_job((v_job->>'job_id')::uuid,(v_job->>'lease_token')::uuid);
  if not exists (
    select from public.communication_consent_events ce
    join public.customers c on c.id=ce.customer_id
    where c.phone_e164='+12025550122' and ce.decision='revoked'
      and ce.source='whatsapp_inbound' and ce.evidence_reference='wamid-stop'
  ) then raise exception 'Inbound STOP did not opt out'; end if;
  v_reserved := public.reserve_whatsapp_message('10000000-0000-4000-8000-000000000021',
    '12345',null,'Automated disclosure: Hello','phase3-window-text',
    'aa000000-0000-4000-8000-000000000021','mock','window-text');
  perform public.enqueue_whatsapp_events(jsonb_build_array(
    jsonb_build_object('key','status:mock-late-link:delivered','type','status',
      'message_id','mock-late-link','status','delivered',
      'timestamp',floor(extract(epoch from now()))::bigint::text)
  ));
  v_job := public.claim_whatsapp_job();
  begin
    perform public.complete_whatsapp_job((v_job->>'job_id')::uuid,(v_job->>'lease_token')::uuid);
    raise exception 'Status before provider ID was incorrectly processed';
  exception when sqlstate 'P0002' then null;
  end;
  perform public.fail_whatsapp_job((v_job->>'job_id')::uuid,(v_job->>'lease_token')::uuid,'OUTBOUND_PENDING');
  update public.jobs set run_at=now() where id=(v_job->>'job_id')::uuid;
  perform public.complete_whatsapp_send((v_reserved->>'id')::uuid,'mock-late-link',null);
  v_job := public.claim_whatsapp_job();
  perform public.complete_whatsapp_job((v_job->>'job_id')::uuid,(v_job->>'lease_token')::uuid);
  if (select status from public.messages where provider_message_id='mock-late-link')<>'delivered' then
    raise exception 'Pending outbound status was not retried';
  end if;

  v_count := public.enqueue_whatsapp_events(jsonb_build_array(
    jsonb_build_object('key','status:mock-outbound-1:read','type','status',
      'message_id','mock-outbound-1','status','read','timestamp',floor(extract(epoch from now()))::bigint::text),
    jsonb_build_object('key','status:mock-outbound-1:delivered','type','status',
      'message_id','mock-outbound-1','status','delivered','timestamp',floor(extract(epoch from now()))::bigint::text)
  ));
  if v_count<>2 then raise exception 'Status enqueue failed'; end if;
  for i in 1..2 loop
    v_job := public.claim_whatsapp_job();
    perform public.complete_whatsapp_job((v_job->>'job_id')::uuid,(v_job->>'lease_token')::uuid);
  end loop;
  if (select status from public.messages where provider_message_id='mock-outbound-1')<>'read' then
    raise exception 'Out-of-order delivery regressed status';
  end if;
  insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
  values('10000000-0000-4000-8000-000000000021','revoked','test','fictional-optout',now());
  begin
    perform public.reserve_whatsapp_message('10000000-0000-4000-8000-000000000021',
      '12345',null,'Hello','phase3-after-optout',
      'aa000000-0000-4000-8000-000000000021','mock','after-optout');
    raise exception 'Opted-out customer accepted';
  exception when sqlstate 'P0001' then null;
  end;
end;
$$;
reset role;
rollback;

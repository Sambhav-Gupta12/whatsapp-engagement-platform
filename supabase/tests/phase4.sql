begin;
insert into auth.users(id,email) values
 ('aa000000-0000-4000-8000-000000000041','phase4-admin@example.invalid');
insert into public.staff_profiles(user_id,display_name,role)
 values('aa000000-0000-4000-8000-000000000041','Phase 4 Admin','admin');
insert into public.segments(id,name) values
 ('20000000-0000-4000-8000-000000000041','Phase 4 synthetic segment');
insert into public.whatsapp_templates(id,business_account_id,provider_template_id,name,language_code,category,approval_status,components,synced_at)
 values('40000000-0000-4000-8000-000000000041','67890','provider-phase4',
 'fictional_campaign','en_US','marketing','approved',
 '[{"type":"BODY","text":"Hello {{1}}"}]',now());
insert into public.customers(id,phone_e164,display_name,is_test)
 select ('10000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,
   '+1202'||lpad(g::text,7,'0'),'Fictional '||g,true from generate_series(1,500) g;
insert into public.segment_customers(segment_id,customer_id)
 select '20000000-0000-4000-8000-000000000041',id from public.customers;
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
 select id,'granted','test','fictional-'||id::text,now()-interval '1 hour' from public.customers;

set local role service_role;
do $$
declare v_id uuid; v_job jsonb; v_prepared jsonb; v_count integer;
begin
  v_id:=public.save_campaign(null,'Synthetic 500',
    '20000000-0000-4000-8000-000000000041',
    '40000000-0000-4000-8000-000000000041',
    '{"1":"display_name"}'::jsonb,'aa000000-0000-4000-8000-000000000041');
  if (public.preview_campaign(v_id,'mock',1000,24)->>'eligibleNow')::integer<>500 then
    raise exception 'Preview count incorrect'; end if;
  v_count:=public.schedule_campaign(v_id,now(),'12345','67890','mock');
  if v_count<>500 then raise exception 'Scheduling count incorrect'; end if;
  if (select count(*) from public.jobs where type='campaign_send')<>500 then
    raise exception 'Jobs not persisted'; end if;
  v_job:=public.claim_campaign_job();
  if v_job is null then raise exception 'Due job not claimed'; end if;
  -- Revocation after schedule must be honored at reservation time.
  insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
  select customer_id,'revoked','test','late-revocation',now()
  from public.campaign_recipients where id=(v_job->>'recipient_id')::uuid;
  v_prepared:=public.prepare_campaign_send((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid,1000,24);
  if v_prepared->>'action'<>'skipped' or v_prepared->>'reason'<>'CONSENT_REQUIRED' then
    raise exception 'Late opt-out not honored'; end if;
  v_job:=public.claim_campaign_job();
  v_prepared:=public.prepare_campaign_send((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid,1000,24);
  if v_prepared->>'action'<>'send' or v_prepared->>'template_name'<>'fictional_campaign' then
    raise exception 'Eligible send not prepared'; end if;
  perform public.finish_campaign_send((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid,(v_prepared->>'message_id')::uuid,
    null,'UNCERTAIN');
  if not exists(select 1 from public.campaign_recipients where id=(v_job->>'recipient_id')::uuid
    and status='uncertain') then raise exception 'Ambiguous send not tracked'; end if;
  v_job:=public.claim_campaign_job();
  v_prepared:=public.prepare_campaign_send((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid,1,24);
  if v_prepared->>'action'<>'deferred' then raise exception 'Daily cap not enforced'; end if;
  v_job:=public.claim_campaign_job();
  perform public.fail_campaign_job((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid,'TRANSIENT_TEST');
  if not exists(select 1 from public.jobs where id=(v_job->>'job_id')::uuid
    and status='queued' and attempts=1 and run_at>now()) then
    raise exception 'Retry backoff not persisted'; end if;
  v_job:=public.claim_campaign_job();
  perform public.change_campaign_status(v_id,'pause');
  v_prepared:=public.prepare_campaign_send((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid,1000,24);
  if v_prepared->>'action'<>'deferred' or not exists(
    select 1 from public.campaign_recipients where id=(v_job->>'recipient_id')::uuid
      and status='pending') then raise exception 'Pause lost a recipient'; end if;
  if public.claim_campaign_job() is not null then raise exception 'Paused campaign claimed'; end if;
  perform public.change_campaign_status(v_id,'resume');
  perform public.change_campaign_status(v_id,'cancel');
  if exists(select 1 from public.jobs j join public.campaign_recipients r
      on r.id=(j.payload->>'recipient_id')::uuid where r.campaign_id=v_id
      and j.status='queued') then raise exception 'Cancellation left queued jobs'; end if;
  begin
    perform public.delete_campaign(v_id);
    raise exception 'Non-draft deletion accepted';
  exception when sqlstate 'P0002' then null;
  end;
  v_id:=public.save_campaign(null,'Disposable draft',
    '20000000-0000-4000-8000-000000000041',
    '40000000-0000-4000-8000-000000000041',
    '{"1":"display_name"}'::jsonb,'aa000000-0000-4000-8000-000000000041');
  perform public.delete_campaign(v_id);
  if exists(select 1 from public.campaigns where id=v_id) then
    raise exception 'Draft deletion failed'; end if;
end $$;
rollback;

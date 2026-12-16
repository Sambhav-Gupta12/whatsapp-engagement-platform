-- Phase 7.5J: bounded, sanitized queue read model. Existing jobs, decisions,
-- recipient outcomes, and message lifecycle fields remain the event evidence.
create index jobs_operations_idx on public.jobs(status,type,run_at,id);
create function public.get_operational_status(p_limit integer default 50)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_counts jsonb; v_recent jsonb; v_oldest numeric; v_expired integer;
  v_uncertain integer; v_deferred integer; v_last timestamptz;
  v_recurring_due integer; v_recurring_recent jsonb;
begin
  if p_limit<1 or p_limit>100 then raise exception 'invalid_limit' using errcode='22023'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('type',type,'status',status,'count',n)),
    '[]'::jsonb) into v_counts from (select type,status,count(*) n from public.jobs
      group by type,status order by type,status) counts;
  select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_recent from (
    select id,type,status,attempts,max_attempts,run_at,lease_expires_at,
      finished_at,case when last_error_code ~ '^[A-Z0-9_]{1,80}$'
        then last_error_code when last_error_code is null then null
        else 'UNCLASSIFIED' end last_error_code
    from public.jobs where status in ('queued','running','failed','cancelled')
    order by case status when 'failed' then 0 when 'running' then 1 else 2 end,
      run_at,id limit p_limit) x;
  select extract(epoch from now()-min(created_at)) into v_oldest
    from public.jobs where status='queued';
  select count(*) into v_expired from public.jobs where status='running'
    and lease_expires_at<now();
  select count(*) into v_deferred from public.jobs where status='queued' and run_at>now();
  select count(*) into v_uncertain from public.messages where direction='outbound'
    and submission_outcome='uncertain';
  select max(updated_at) into v_last from public.jobs;
  select count(*) into v_recurring_due from public.recurring_campaigns
    where status='active' and next_run_at<=now();
  select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_recurring_recent from (
    select recurring_campaign_id,local_date,outcome,reason_code,campaign_id,created_at
    from public.recurring_run_events order by created_at desc,id desc limit p_limit) x;
  return jsonb_build_object('asOf',now(),'counts',v_counts,'jobs',v_recent,
    'oldestPendingSeconds',v_oldest,'expiredLeases',v_expired,
    'deferredJobs',v_deferred,'uncertainOutcomes',v_uncertain,
    'lastJobUpdateAt',v_last,'recurringDue',v_recurring_due,
    'recentRecurringRuns',v_recurring_recent);
end; $$;
revoke all on function public.get_operational_status(integer)
  from public,anon,authenticated;
grant execute on function public.get_operational_status(integer) to service_role;

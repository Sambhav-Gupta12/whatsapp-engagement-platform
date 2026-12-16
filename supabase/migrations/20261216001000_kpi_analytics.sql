-- Phase 8. Service-role only, bounded, read-only aggregate reporting.
create function public.analytics_report(
  p_kind text,p_start text,p_end text,p_timezone text default 'Asia/Kolkata',
  p_scope text default 'mock',p_campaign_id uuid default null,p_recurring_id uuid default null,
  p_segment_id uuid default null,p_grouping text default 'day',p_page integer default 1,
  p_page_size integer default 20,p_sort text default 'scheduled_desc')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_start timestamptz; v_end timestamptz; v_result jsonb; v_filters jsonb;
begin
  if p_kind not in ('overview','daily-outreach','campaigns','campaign-detail','leads',
      'automation','follow-ups','trends') or p_scope not in ('mock','live')
      or p_grouping not in ('day','week') or p_sort not in
      ('scheduled_desc','accepted_desc','response_rate_desc')
      or p_page not between 1 and 10000 or p_page_size not between 1 and 100 then
    raise exception 'invalid analytics filter' using errcode='22023';
  end if;
  if not exists(select 1 from pg_timezone_names where name=p_timezone) then
    raise exception 'invalid timezone' using errcode='22023';
  end if;
  begin
    v_start:=case when p_start ~ '^\d{4}-\d{2}-\d{2}$'
      then (p_start::date::timestamp at time zone p_timezone) else p_start::timestamptz end;
    v_end:=case when p_end ~ '^\d{4}-\d{2}-\d{2}$'
      then (p_end::date::timestamp at time zone p_timezone) else p_end::timestamptz end;
  exception when others then
    raise exception 'invalid date range' using errcode='22023';
  end;
  if v_end<=v_start or v_end-v_start>interval '90 days' then
    raise exception 'invalid date range' using errcode='22023';
  end if;
  v_filters:=jsonb_build_object('start',v_start,'end',v_end,'timezone',p_timezone,
    'scope',p_scope,'campaignId',p_campaign_id,'recurringCampaignId',p_recurring_id,
    'segmentId',p_segment_id,'grouping',p_grouping);
  if p_kind='campaign-detail' and not exists(select 1 from public.campaigns where id=p_campaign_id) then
    raise exception 'campaign missing' using errcode='P0002';
  end if;

  if p_kind in ('campaigns','campaign-detail') then
    with selected as (
      select c.id,c.name,c.status,c.scheduled_at,c.started_at,c.finished_at,c.created_at,
        c.segment_id,c.template_id,c.recurring_campaign_id,c.occurrence_local_date,
        count(r.id)::integer as recipient_count,
        count(r.id) filter(where r.status='pending')::integer as pending,
        count(r.id) filter(where r.status='submitted')::integer as submitted_recipients,
        null::integer as eligible,
        count(r.id) filter(where r.status in ('pending','queued','submitted'))::integer as active_recipients,
        count(r.id) filter(where r.status='skipped')::integer as skipped,
        count(r.id) filter(where r.outcome_code like 'DEFERRED_%')::integer as deferred,
        count(r.id) filter(where r.status='failed')::integer as failed_recipients,
        count(r.id) filter(where r.outcome_code is not null and r.status='skipped')::integer as suppressed,
        coalesce((select jsonb_object_agg(reason,n) from (
          select r2.outcome_code reason,count(*) n from public.campaign_recipients r2
          join public.customers cu2 on cu2.id=r2.customer_id
          where r2.campaign_id=c.id and r2.status='skipped'
            and cu2.is_test=(p_scope='mock') and r2.outcome_code is not null
          group by r2.outcome_code) q),'{}'::jsonb) as suppression_reasons,
        (select count(*)::integer from public.messages m join public.campaign_recipients rr
          on rr.id=m.campaign_recipient_id where rr.campaign_id=c.id and m.send_mode=p_scope
          and m.direction='outbound') as reserved,
        (select count(*)::integer from public.messages m join public.campaign_recipients rr
          on rr.id=m.campaign_recipient_id where rr.campaign_id=c.id and m.send_mode=p_scope
          and m.provider_accepted_at is not null) as accepted,
        (select count(*)::integer from public.messages m join public.campaign_recipients rr
          on rr.id=m.campaign_recipient_id where rr.campaign_id=c.id and m.send_mode=p_scope
          and m.delivered_at is not null) as delivered,
        (select count(*)::integer from public.messages m join public.campaign_recipients rr
          on rr.id=m.campaign_recipient_id where rr.campaign_id=c.id and m.send_mode=p_scope
          and m.read_at is not null) as read_count,
        (select count(*)::integer from public.messages m join public.campaign_recipients rr
          on rr.id=m.campaign_recipient_id where rr.campaign_id=c.id and m.send_mode=p_scope
          and m.submission_outcome='uncertain') as uncertain,
        (select count(distinct m.customer_id)::integer from public.messages m
          left join public.messages ref on ref.id=m.reply_to_message_id
          join public.campaign_recipients rr on rr.id=coalesce(ref.campaign_recipient_id,m.inferred_campaign_recipient_id)
          where rr.campaign_id=c.id and m.direction='inbound'
          and exists(select 1 from public.customers cu where cu.id=m.customer_id
            and cu.is_test=(p_scope='mock'))) as responding_customers,
        (select count(*)::integer from public.messages m
          join public.messages ref on ref.id=m.reply_to_message_id
          join public.campaign_recipients rr on rr.id=ref.campaign_recipient_id
          where rr.campaign_id=c.id and m.attribution_method='explicit_reply'
          and exists(select 1 from public.customers cu where cu.id=m.customer_id
            and cu.is_test=(p_scope='mock'))) as explicit_responses,
        (select count(*)::integer from public.messages m
          join public.campaign_recipients rr on rr.id=m.inferred_campaign_recipient_id
          where rr.campaign_id=c.id and m.attribution_method='recent_submitted'
          and exists(select 1 from public.customers cu where cu.id=m.customer_id
            and cu.is_test=(p_scope='mock'))) as inferred_responses,
        (select count(*)::integer from public.leads l join public.campaign_recipients rr
          on rr.id=l.campaign_recipient_id where rr.campaign_id=c.id
          and exists(select 1 from public.customers cu where cu.id=l.customer_id
            and cu.is_test=(p_scope='mock'))) as attributed_leads,
        (select count(*)::integer from public.leads l join public.campaign_recipients rr
          on rr.id=l.campaign_recipient_id where rr.campaign_id=c.id and l.status='converted'
          and exists(select 1 from public.customers cu where cu.id=l.customer_id
            and cu.is_test=(p_scope='mock'))) as attributed_conversions
      from public.campaigns c left join public.campaign_recipients r on r.campaign_id=c.id
        and exists(select 1 from public.customers cu where cu.id=r.customer_id
          and cu.is_test=(p_scope='mock'))
      where c.created_at>=v_start and c.created_at<v_end
        and (p_campaign_id is null or c.id=p_campaign_id)
        and (p_recurring_id is null or c.recurring_campaign_id=p_recurring_id)
        and (p_segment_id is null or c.segment_id=p_segment_id)
      group by c.id
    ), shaped as (
      select *,round(100.0*delivered/nullif(accepted,0),2) delivery_rate,
        round(100.0*read_count/nullif(accepted,0),2) read_rate,
        round(100.0*responding_customers/nullif(recipient_count,0),2) response_rate,
        round(100.0*attributed_conversions/nullif(attributed_leads,0),2) conversion_rate
      from selected
    ), sorted as (
      select * from shaped order by
        case when p_sort='scheduled_desc' then scheduled_at end desc nulls last,
        case when p_sort='accepted_desc' then accepted end desc nulls last,
        case when p_sort='response_rate_desc' then response_rate end desc nulls last,
        created_at desc,id desc
      limit p_page_size offset (p_page-1)*p_page_size
    )
    select jsonb_build_object('filters',v_filters,'items',coalesce((select jsonb_agg(to_jsonb(sorted)) from sorted),'[]'::jsonb),
      'total',(select count(*) from shaped),'page',p_page,'pageSize',p_page_size,
      'observation','lifetime_to_date') into v_result;
    if p_kind='campaign-detail' then
      if (v_result->>'total')::integer=0 then raise exception 'campaign outside filters' using errcode='P0002'; end if;
      return jsonb_build_object('filters',v_filters,'campaign',v_result->'items'->0,
        'observation','lifetime_to_date');
    end if;
    return v_result;
  end if;

  -- All other reports use event time for period counts and current state only for named snapshots.
  with recipients as (
    select r.*,c.recurring_campaign_id,c.segment_id from public.campaign_recipients r
      join public.campaigns c on c.id=r.campaign_id
      join public.customers cu on cu.id=r.customer_id
    where cu.is_test=(p_scope='mock') and (p_campaign_id is null or c.id=p_campaign_id)
      and (p_recurring_id is null or c.recurring_campaign_id=p_recurring_id)
      and (p_segment_id is null or c.segment_id=p_segment_id)
  ), scoped_messages as (
    select m.* from public.messages m join public.customers cu on cu.id=m.customer_id
    where cu.is_test=(p_scope='mock') and
      (m.direction='inbound' or m.send_mode=p_scope)
      and (p_campaign_id is null and p_recurring_id is null and p_segment_id is null or exists(select 1 from recipients r
        where r.id=coalesce(m.campaign_recipient_id,m.inferred_campaign_recipient_id)
        or r.id=(select ref.campaign_recipient_id from public.messages ref where ref.id=m.reply_to_message_id)))
  ), scoped_leads as (
    select l.* from public.leads l join public.customers cu on cu.id=l.customer_id
    where cu.is_test=(p_scope='mock') and (p_campaign_id is null and p_recurring_id is null
      and p_segment_id is null or exists(select 1 from recipients r where r.id=l.campaign_recipient_id))
  ), scoped_followups as (
    select f.* from public.follow_ups f join public.customers cu on cu.id=f.customer_id
    where cu.is_test=(p_scope='mock') and (p_campaign_id is null and p_recurring_id is null
      and p_segment_id is null or exists(select 1 from scoped_leads l where l.id=f.lead_id))
  ), outreach as (
    select jsonb_build_object(
      'uniqueTargetedCustomers',(select count(distinct customer_id) from recipients where created_at>=v_start and created_at<v_end),
      'recipientRecords',(select count(*) from recipients where created_at>=v_start and created_at<v_end),
      'eligibleRecipients',null,
      'activeRecipients',(select count(*) from recipients where created_at>=v_start and created_at<v_end and status in ('pending','queued','submitted')),
      'skippedRecipients',(select count(*) from recipients where updated_at>=v_start and updated_at<v_end and status='skipped'),
      'deferredRecipients',(select count(*) from recipients where updated_at>=v_start and updated_at<v_end and outcome_code like 'DEFERRED_%'),
      'reservedMessages',(select count(*) from scoped_messages where direction='outbound' and created_at>=v_start and created_at<v_end),
      'acceptedMessages',(select count(*) from scoped_messages where direction='outbound' and provider_accepted_at>=v_start and provider_accepted_at<v_end),
      'acceptedCampaignMessages',(select count(*) from scoped_messages where campaign_recipient_id is not null and provider_accepted_at>=v_start and provider_accepted_at<v_end),
      'deliveredMessages',(select count(*) from scoped_messages where delivered_at>=v_start and delivered_at<v_end),
      'readMessages',(select count(*) from scoped_messages where read_at>=v_start and read_at<v_end),
      'failedMessages',(select count(*) from scoped_messages where submission_outcome='rejected' and outcome_recorded_at>=v_start and outcome_recorded_at<v_end),
      'uncertainMessages',(select count(*) from scoped_messages where submission_outcome='uncertain' and outcome_recorded_at>=v_start and outcome_recorded_at<v_end),
      'recurringOccurrences',(select count(*) from public.campaigns c where c.recurring_campaign_id is not null
        and c.created_at>=v_start and c.created_at<v_end and (p_recurring_id is null or c.recurring_campaign_id=p_recurring_id)
        and (p_campaign_id is null or c.id=p_campaign_id) and (p_segment_id is null or c.segment_id=p_segment_id))
    ) value
  ), engagement as (
    select jsonb_build_object(
      'inboundMessages',(select count(*) from scoped_messages where direction='inbound' and provider_occurred_at>=v_start and provider_occurred_at<v_end),
      'uniqueRespondingCustomers',(select count(distinct customer_id) from scoped_messages where direction='inbound' and provider_occurred_at>=v_start and provider_occurred_at<v_end),
      'campaignAttributedRespondingCustomers',(select count(distinct m.customer_id) from scoped_messages m
        where m.direction='inbound' and m.provider_occurred_at>=v_start and m.provider_occurred_at<v_end
        and (m.inferred_campaign_recipient_id is not null or exists(select 1 from public.messages ref where ref.id=m.reply_to_message_id and ref.campaign_recipient_id is not null))),
      'explicitResponses',(select count(*) from scoped_messages where attribution_method='explicit_reply' and provider_occurred_at>=v_start and provider_occurred_at<v_end),
      'inferredResponses',(select count(*) from scoped_messages where attribution_method='recent_submitted' and provider_occurred_at>=v_start and provider_occurred_at<v_end)
    ) value
  ), crm as (
    select jsonb_build_object(
      'newLeads',(select count(*) from scoped_leads where created_at>=v_start and created_at<v_end),
      'automaticallyCreatedLeads',(select count(*) from scoped_leads where engagement_decision_id is not null and created_at>=v_start and created_at<v_end),
      'qualifiedTransitions',(select count(*) from public.lead_activities a join scoped_leads l on l.id=a.lead_id
        where a.activity_type='status_change' and a.details->>'to'='qualified' and a.occurred_at>=v_start and a.occurred_at<v_end),
      'convertedTransitions',(select count(*) from public.lead_activities a join scoped_leads l on l.id=a.lead_id
        where a.activity_type='status_change' and a.details->>'to'='converted' and a.occurred_at>=v_start and a.occurred_at<v_end),
      'lostTransitions',(select count(*) from public.lead_activities a join scoped_leads l on l.id=a.lead_id
        where a.activity_type='status_change' and a.details->>'to'='lost' and a.occurred_at>=v_start and a.occurred_at<v_end),
      'currentActiveLeads',(select count(*) from scoped_leads where status not in ('converted','lost')),
      'currentStatusDistribution',(select coalesce(jsonb_object_agg(status,n),'{}'::jsonb) from
        (select status,count(*) n from scoped_leads group by status) q),
      'purchaseIntentDistribution',(select coalesce(jsonb_object_agg(purchase_intent,n),'{}'::jsonb) from
        (select purchase_intent,count(*) n from scoped_leads group by purchase_intent) q),
      'cohortCreated',(select count(*) from scoped_leads where created_at>=v_start and created_at<v_end),
      'cohortConverted',(select count(*) from scoped_leads where created_at>=v_start and created_at<v_end and status='converted'),
      'campaignAttributedLeads',(select count(*) from scoped_leads where campaign_recipient_id is not null and created_at>=v_start and created_at<v_end),
      'lostReasons',(select coalesce(jsonb_object_agg(lost_reason,n),'{}'::jsonb) from
        (select lost_reason,count(*) n from scoped_leads where status='lost' and lost_reason is not null group by lost_reason) q)
    ) value
  ), automation as (
    select jsonb_build_object(
      'eligibleInboundEnquiries',(select count(*) from scoped_messages where direction='inbound' and provider_occurred_at>=v_start and provider_occurred_at<v_end),
      'processedInboundEnquiries',(select count(distinct d.source_message_id) from public.engagement_decisions d
        join scoped_messages m on m.id=d.source_message_id where m.provider_occurred_at>=v_start and m.provider_occurred_at<v_end),
      'decisionActions',(select coalesce(jsonb_object_agg(action,n),'{}'::jsonb) from
        (select d.action,count(*) n from public.engagement_decisions d join scoped_messages m on m.id=d.source_message_id
          where m.provider_occurred_at>=v_start and m.provider_occurred_at<v_end group by d.action) q),
      'decisionStatuses',(select coalesce(jsonb_object_agg(status,n),'{}'::jsonb) from
        (select d.status,count(*) n from public.engagement_decisions d join scoped_messages m on m.id=d.source_message_id
          where m.provider_occurred_at>=v_start and m.provider_occurred_at<v_end group by d.status) q),
      'autonomousReservations',(select count(*) from scoped_messages where sender_origin='autonomous_engagement' and created_at>=v_start and created_at<v_end),
      'acceptedAutonomousReplies',(select count(*) from scoped_messages where sender_origin='autonomous_engagement' and provider_accepted_at>=v_start and provider_accepted_at<v_end),
      'failedAutonomousReplies',(select count(*) from scoped_messages where sender_origin='autonomous_engagement' and submission_outcome='rejected' and outcome_recorded_at>=v_start and outcome_recorded_at<v_end),
      'uncertainAutonomousReplies',(select count(*) from scoped_messages where sender_origin='autonomous_engagement' and submission_outcome='uncertain' and outcome_recorded_at>=v_start and outcome_recorded_at<v_end),
      'suppressedAutonomousReplies',(select count(*) from public.jobs j where j.type='autonomous_reply'
        and j.status='cancelled' and j.payload->>'mode'=p_scope
        and j.finished_at>=v_start and j.finished_at<v_end),
      'humanReplies',(select count(*) from scoped_messages where sender_origin='manual_reply' and provider_accepted_at>=v_start and provider_accepted_at<v_end),
      'handoffs',(select count(*) from public.conversation_handoffs h
        join public.conversations c on c.id=h.conversation_id
        join public.customers cu on cu.id=c.customer_id
        where cu.is_test=(p_scope='mock') and h.requested_at>=v_start and h.requested_at<v_end
        and (p_campaign_id is null and p_recurring_id is null and p_segment_id is null
          or exists(select 1 from recipients r where r.customer_id=c.customer_id))),
      'clarifications',(select count(*) from public.engagement_decisions d join scoped_messages m on m.id=d.source_message_id
        where d.action='clarify' and d.created_at>=v_start and d.created_at<v_end),
      'aiFailures',(select count(*) from public.jobs j where j.type='engagement_process' and j.status='failed'
        and j.payload->>'mode'=p_scope and j.finished_at>=v_start and j.finished_at<v_end),
      'autonomousLatencySampleCount',(select count(*) from scoped_messages m join public.engagement_decisions d on d.id=m.engagement_decision_id
        join public.messages source on source.id=d.source_message_id where m.sender_origin='autonomous_engagement'
        and m.provider_accepted_at>=v_start and m.provider_accepted_at<v_end
        and m.provider_accepted_at>=source.provider_occurred_at),
      'autonomousAverageLatencySeconds',(select round(avg(extract(epoch from m.provider_accepted_at-source.provider_occurred_at))::numeric,2)
        from scoped_messages m join public.engagement_decisions d on d.id=m.engagement_decision_id
        join public.messages source on source.id=d.source_message_id where m.sender_origin='autonomous_engagement'
        and m.provider_accepted_at>=v_start and m.provider_accepted_at<v_end
        and m.provider_accepted_at>=source.provider_occurred_at),
      'humanAverageLatencySeconds',null
    ) value
  ), followups as (
    select jsonb_build_object(
      'created',(select count(*) from scoped_followups where created_at>=v_start and created_at<v_end),
      'scheduledCurrent',(select count(*) from scoped_followups where status='scheduled'),
      'completed',(select count(*) from scoped_followups where status='completed' and finished_at>=v_start and finished_at<v_end),
      'cancelled',(select count(*) from scoped_followups where status='cancelled' and finished_at>=v_start and finished_at<v_end),
      'overdueCurrent',(select count(*) from scoped_followups where status='scheduled' and due_at<now()),
      'createdCohortCompleted',(select count(*) from scoped_followups where created_at>=v_start and created_at<v_end and status='completed'),
      'automatedReservations',(select count(*) from scoped_messages where follow_up_id is not null and created_at>=v_start and created_at<v_end),
      'automatedDispatchAttempts',null,
      'createdJobAttemptsCurrent',(select coalesce(sum(j.attempts),0) from public.jobs j
        join scoped_followups f on f.id=j.follow_up_id where j.type='engagement_follow_up'
        and j.created_at>=v_start and j.created_at<v_end),
      'acceptedMessages',(select count(*) from scoped_messages where follow_up_id is not null and provider_accepted_at>=v_start and provider_accepted_at<v_end),
      'failedMessages',(select count(*) from scoped_messages where follow_up_id is not null and submission_outcome='rejected' and outcome_recorded_at>=v_start and outcome_recorded_at<v_end),
      'uncertainMessages',(select count(*) from scoped_messages where follow_up_id is not null and submission_outcome='uncertain' and outcome_recorded_at>=v_start and outcome_recorded_at<v_end)
    ) value
  )
  select jsonb_build_object('filters',v_filters,'outreach',outreach.value,'engagement',engagement.value,
    'crm',crm.value,'automation',automation.value,'followUps',followups.value)
    into v_result from outreach,engagement,crm,automation,followups;
  -- Response rate is a recipient cohort outcome observed to date, not a ratio of unrelated period events.
  v_result:=jsonb_set(v_result,'{engagement,campaignResponseRate}',
    coalesce((select to_jsonb(round(100.0*count(distinct m.customer_id)/
      nullif((v_result#>>'{outreach,uniqueTargetedCustomers}')::numeric,0),2))
      from public.messages m left join public.messages ref on ref.id=m.reply_to_message_id
      join public.campaign_recipients r on r.id=coalesce(ref.campaign_recipient_id,m.inferred_campaign_recipient_id)
      join public.campaigns c on c.id=r.campaign_id
      join public.customers cu on cu.id=r.customer_id
      where m.direction='inbound' and r.created_at>=v_start and r.created_at<v_end
        and cu.is_test=(p_scope='mock') and (p_campaign_id is null or c.id=p_campaign_id)
        and (p_recurring_id is null or c.recurring_campaign_id=p_recurring_id)
        and (p_segment_id is null or c.segment_id=p_segment_id)),'null'::jsonb));
  v_result:=jsonb_set(v_result,'{crm,cohortConversionRate}',
    coalesce(to_jsonb(round(100.0*(v_result#>>'{crm,cohortConverted}')::numeric/
      nullif((v_result#>>'{crm,cohortCreated}')::numeric,0),2)),'null'::jsonb));
  v_result:=jsonb_set(v_result,'{automation,handlingRate}',
    coalesce(to_jsonb(round(100.0*(v_result#>>'{automation,processedInboundEnquiries}')::numeric/
      nullif((v_result#>>'{automation,eligibleInboundEnquiries}')::numeric,0),2)),'null'::jsonb));
  v_result:=jsonb_set(v_result,'{followUps,createdCohortCompletionRate}',
    coalesce(to_jsonb(round(100.0*(v_result#>>'{followUps,createdCohortCompleted}')::numeric/
      nullif((v_result#>>'{followUps,created}')::numeric,0),2)),'null'::jsonb));
  if p_kind='overview' then return v_result; end if;
  if p_kind='daily-outreach' then
    return jsonb_build_object('filters',v_filters,'outreach',v_result->'outreach',
      'dailyTarget',(select max(max_recipients) from public.recurring_campaigns where id=p_recurring_id),
      'remainingCapacity',null,
      'targetAchievementRate',
        (select round(100.0*(v_result#>>'{outreach,recipientRecords}')::numeric/
          nullif(max(max_recipients)*greatest(1,((v_end at time zone p_timezone)::date-
            (v_start at time zone p_timezone)::date)),0),2)
          from public.recurring_campaigns where id=p_recurring_id),
      'note','Target is configured maximum audience for a selected recurring campaign; capacity is policy-dependent');
  end if;
  if p_kind='leads' then return jsonb_build_object('filters',v_filters,'crm',v_result->'crm'); end if;
  if p_kind='automation' then return jsonb_build_object('filters',v_filters,'automation',v_result->'automation'); end if;
  if p_kind='follow-ups' then return jsonb_build_object('filters',v_filters,'followUps',v_result->'followUps'); end if;
  if p_kind='trends' then
    with buckets as (
      select generate_series(date_trunc(p_grouping,v_start at time zone p_timezone),
        date_trunc(p_grouping,(v_end-interval '1 microsecond') at time zone p_timezone),
        case when p_grouping='week' then interval '1 week' else interval '1 day' end) as local_start
    ), periods as (
      select local_start,local_start at time zone p_timezone as bucket_start,
        (local_start+case when p_grouping='week' then interval '1 week' else interval '1 day' end)
          at time zone p_timezone as bucket_end from buckets
    )
    select jsonb_build_object('filters',v_filters,'buckets',coalesce(jsonb_agg(jsonb_build_object(
      'date',local_start::date,'targetedCustomers',(select count(distinct r.customer_id) from public.campaign_recipients r
        join public.campaigns c on c.id=r.campaign_id join public.customers cu on cu.id=r.customer_id
        where cu.is_test=(p_scope='mock') and r.created_at>=greatest(bucket_start,v_start) and r.created_at<least(bucket_end,v_end)
        and (p_campaign_id is null or c.id=p_campaign_id) and (p_recurring_id is null or c.recurring_campaign_id=p_recurring_id)
        and (p_segment_id is null or c.segment_id=p_segment_id)),
      'acceptedCampaignMessages',(select count(*) from public.messages m join public.campaign_recipients r on r.id=m.campaign_recipient_id
        join public.campaigns c on c.id=r.campaign_id where m.send_mode=p_scope
        and m.provider_accepted_at>=greatest(bucket_start,v_start) and m.provider_accepted_at<least(bucket_end,v_end)
        and (p_campaign_id is null or c.id=p_campaign_id) and (p_recurring_id is null or c.recurring_campaign_id=p_recurring_id)
        and (p_segment_id is null or c.segment_id=p_segment_id)),
      'deliveredMessages',(select count(*) from public.messages m join public.campaign_recipients r on r.id=m.campaign_recipient_id
        join public.campaigns c on c.id=r.campaign_id where m.send_mode=p_scope
        and m.delivered_at>=greatest(bucket_start,v_start) and m.delivered_at<least(bucket_end,v_end)
        and (p_campaign_id is null or c.id=p_campaign_id) and (p_recurring_id is null or c.recurring_campaign_id=p_recurring_id)
        and (p_segment_id is null or c.segment_id=p_segment_id)),
      'readMessages',(select count(*) from public.messages m join public.campaign_recipients r on r.id=m.campaign_recipient_id
        join public.campaigns c on c.id=r.campaign_id where m.send_mode=p_scope
        and m.read_at>=greatest(bucket_start,v_start) and m.read_at<least(bucket_end,v_end)
        and (p_campaign_id is null or c.id=p_campaign_id) and (p_recurring_id is null or c.recurring_campaign_id=p_recurring_id)
        and (p_segment_id is null or c.segment_id=p_segment_id)),
      'inboundMessages',(select count(*) from public.messages m join public.customers cu on cu.id=m.customer_id
        where m.direction='inbound' and cu.is_test=(p_scope='mock')
        and m.provider_occurred_at>=greatest(bucket_start,v_start) and m.provider_occurred_at<least(bucket_end,v_end)
        and (p_campaign_id is null and p_recurring_id is null and p_segment_id is null
          or exists(select 1 from public.campaign_recipients r join public.campaigns c on c.id=r.campaign_id
            where r.id=coalesce(m.inferred_campaign_recipient_id,
              (select ref.campaign_recipient_id from public.messages ref where ref.id=m.reply_to_message_id))
            and (p_campaign_id is null or c.id=p_campaign_id)
            and (p_recurring_id is null or c.recurring_campaign_id=p_recurring_id)
            and (p_segment_id is null or c.segment_id=p_segment_id)))),
      'uniqueRespondingCustomers',(select count(distinct m.customer_id) from public.messages m join public.customers cu on cu.id=m.customer_id
        where m.direction='inbound' and cu.is_test=(p_scope='mock')
        and m.provider_occurred_at>=greatest(bucket_start,v_start) and m.provider_occurred_at<least(bucket_end,v_end)
        and (p_campaign_id is null and p_recurring_id is null and p_segment_id is null
          or exists(select 1 from public.campaign_recipients r join public.campaigns c on c.id=r.campaign_id
            where r.id=coalesce(m.inferred_campaign_recipient_id,
              (select ref.campaign_recipient_id from public.messages ref where ref.id=m.reply_to_message_id))
            and (p_campaign_id is null or c.id=p_campaign_id)
            and (p_recurring_id is null or c.recurring_campaign_id=p_recurring_id)
            and (p_segment_id is null or c.segment_id=p_segment_id)))),
      'newLeads',(select count(*) from public.leads l join public.customers cu on cu.id=l.customer_id
        where cu.is_test=(p_scope='mock') and l.created_at>=greatest(bucket_start,v_start) and l.created_at<least(bucket_end,v_end)
        and (p_campaign_id is null and p_recurring_id is null and p_segment_id is null
          or exists(select 1 from public.campaign_recipients r join public.campaigns c on c.id=r.campaign_id
            where r.id=l.campaign_recipient_id and (p_campaign_id is null or c.id=p_campaign_id)
            and (p_recurring_id is null or c.recurring_campaign_id=p_recurring_id)
            and (p_segment_id is null or c.segment_id=p_segment_id)))),
      'convertedLeads',(select count(*) from public.lead_activities a join public.leads l on l.id=a.lead_id
        join public.customers cu on cu.id=l.customer_id where cu.is_test=(p_scope='mock')
        and a.activity_type='status_change' and a.details->>'to'='converted'
        and a.occurred_at>=greatest(bucket_start,v_start) and a.occurred_at<least(bucket_end,v_end)
        and (p_campaign_id is null and p_recurring_id is null and p_segment_id is null
          or exists(select 1 from public.campaign_recipients r join public.campaigns c on c.id=r.campaign_id
            where r.id=l.campaign_recipient_id and (p_campaign_id is null or c.id=p_campaign_id)
            and (p_recurring_id is null or c.recurring_campaign_id=p_recurring_id)
            and (p_segment_id is null or c.segment_id=p_segment_id)))),
      'acceptedAutonomousReplies',case when p_campaign_id is not null or p_recurring_id is not null or p_segment_id is not null
        then null else (select count(*) from public.messages m where m.send_mode=p_scope
        and m.sender_origin='autonomous_engagement' and m.provider_accepted_at>=greatest(bucket_start,v_start)
        and m.provider_accepted_at<least(bucket_end,v_end)) end,
      'humanHandoffs',case when p_campaign_id is not null or p_recurring_id is not null or p_segment_id is not null
        then null else (select count(*) from public.conversation_handoffs h
        join public.conversations c on c.id=h.conversation_id join public.customers cu on cu.id=c.customer_id
        where cu.is_test=(p_scope='mock') and h.requested_at>=greatest(bucket_start,v_start)
        and h.requested_at<least(bucket_end,v_end)) end,
      'completedFollowUps',case when p_campaign_id is not null or p_recurring_id is not null or p_segment_id is not null
        then null else (select count(*) from public.follow_ups f join public.customers cu on cu.id=f.customer_id
        where cu.is_test=(p_scope='mock') and f.status='completed' and f.finished_at>=greatest(bucket_start,v_start)
        and f.finished_at<least(bucket_end,v_end)) end
      ) order by local_start),'[]'::jsonb)) into v_result from periods;
    return v_result;
  end if;
  raise exception 'unsupported report' using errcode='22023';
end; $$;
revoke all on function public.analytics_report(text,text,text,text,text,uuid,uuid,uuid,text,integer,integer,text)
  from public,anon,authenticated;
grant execute on function public.analytics_report(text,text,text,text,text,uuid,uuid,uuid,text,integer,integer,text)
  to service_role;

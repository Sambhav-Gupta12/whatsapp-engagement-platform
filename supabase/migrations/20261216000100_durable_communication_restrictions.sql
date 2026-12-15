-- Phase 7.5A: signed inbound classifications become durable in the same transaction
-- as the inbound message. Existing consent and outbound function contracts remain intact.
alter table public.communication_consent_events
  add column source_message_id uuid;
alter table public.communication_consent_events
  add constraint consent_source_message_customer_fk
  foreign key (source_message_id,customer_id) references public.messages(id,customer_id);
create unique index consent_source_message_once_idx
  on public.communication_consent_events(source_message_id)
  where source_message_id is not null;

create table public.customer_marketing_restrictions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id),
  source_message_id uuid not null unique,
  kind text not null check (kind in ('opt_out','hold')),
  status text not null default 'active' check (status in ('active','resolved')),
  observed_at timestamptz not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.staff_profiles(user_id),
  resolution_reason text,
  foreign key (source_message_id,customer_id) references public.messages(id,customer_id),
  check ((status='resolved')=(resolved_at is not null)),
  check ((status='resolved')=(resolved_by is not null)),
  check ((status='resolved')=(nullif(btrim(resolution_reason),'') is not null))
);
create index customer_marketing_restrictions_active_idx
  on public.customer_marketing_restrictions(customer_id)
  where status='active';
alter table public.customer_marketing_restrictions enable row level security;
revoke all on public.customer_marketing_restrictions from public,anon,authenticated,service_role;
grant select,insert on public.customer_marketing_restrictions to service_role;

-- This trigger fires before the older conversation-tracking AFTER INSERT triggers.
-- The event payload was derived from a signature-verified webhook by the server.
create function app_private.apply_inbound_communication_restriction() returns trigger
language plpgsql set search_path = '' as $$
declare v_kind text; v_event_id bigint;
begin
  if new.direction<>'inbound' then return new; end if;
  select payload->>'restriction' into v_kind from public.webhook_events
    where provider='whatsapp' and dedupe_key='in:'||new.provider_message_id
      and event_type='inbound';
  if v_kind not in ('global_opt_out','marketing_opt_out','marketing_hold')
    or v_kind is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.customer_id::text,0));
  if v_kind='global_opt_out' then
    insert into public.communication_consent_events
      (customer_id,decision,source,evidence_reference,occurred_at,source_message_id)
    values(new.customer_id,'revoked','whatsapp_inbound',new.provider_message_id,
      new.provider_occurred_at,new.id)
    on conflict(customer_id,channel,source,evidence_reference) do nothing
    returning id into v_event_id;
    if v_event_id is not null then
      insert into public.customer_activities(customer_id,activity_type,details)
        values(new.customer_id,'opted_out',jsonb_build_object('consent_event_id',v_event_id));
    end if;
  else
    insert into public.customer_marketing_restrictions
      (customer_id,source_message_id,kind,observed_at)
    values(new.customer_id,new.id,
      case when v_kind='marketing_opt_out' then 'opt_out' else 'hold' end,
      new.provider_occurred_at)
    on conflict(source_message_id) do nothing;
  end if;
  return new;
end; $$;
revoke all on function app_private.apply_inbound_communication_restriction()
  from public,anon,authenticated,service_role;
create trigger apply_inbound_communication_restriction_after_insert
after insert on public.messages for each row
execute function app_private.apply_inbound_communication_restriction();

-- No caller may insert a marketing-template outbound reservation while a hold
-- or marketing opt-out is active. Utility/text support retains global consent rules.
create function app_private.block_restricted_marketing_message() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.direction='outbound' and new.template_id is not null
    and exists(select 1 from public.whatsapp_templates t
      where t.id=new.template_id and t.category='marketing') then
    perform pg_advisory_xact_lock(hashtextextended(new.customer_id::text,0));
    if exists(select 1 from public.customer_marketing_restrictions r
      where r.customer_id=new.customer_id and r.status='active') then
      raise exception 'marketing_restricted' using errcode='P0001';
    end if;
  end if;
  return new;
end; $$;
revoke all on function app_private.block_restricted_marketing_message()
  from public,anon,authenticated,service_role;
create trigger block_restricted_marketing_message_before_insert
before insert on public.messages for each row
execute function app_private.block_restricted_marketing_message();

create function public.resolve_customer_marketing_restriction(
  p_customer_id uuid,p_restriction_id uuid,p_actor uuid,p_reason text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.customer_marketing_restrictions%rowtype;
begin
  if not exists(select 1 from public.staff_profiles
    where user_id=p_actor and role='admin' and status='active') then
    raise exception 'admin_required' using errcode='P0001'; end if;
  if length(btrim(coalesce(p_reason,''))) not between 3 and 500 then
    raise exception 'resolution_reason_required' using errcode='22023'; end if;
  select * into v_row from public.customer_marketing_restrictions
    where id=p_restriction_id and customer_id=p_customer_id for update;
  if not found then raise exception 'restriction_not_found' using errcode='P0002'; end if;
  if v_row.status<>'active' then raise exception 'already_resolved' using errcode='P0001'; end if;
  update public.customer_marketing_restrictions set status='resolved',
    resolved_at=now(),resolved_by=p_actor,resolution_reason=btrim(p_reason)
    where id=p_restriction_id returning * into v_row;
  return to_jsonb(v_row);
end; $$;
revoke all on function public.resolve_customer_marketing_restriction(uuid,uuid,uuid,text)
  from public,anon,authenticated;
grant execute on function public.resolve_customer_marketing_restriction(uuid,uuid,uuid,text)
  to service_role;

-- The existing Phase 7 wrapper still owns complaint, relevance and base send
-- policies. This wrapper adds a serialized marketing gate before reservation.
create function public.prepare_campaign_send_with_restrictions(
  p_job_id uuid,p_lease_token uuid,p_daily_limit integer,p_cooldown_hours integer
) returns jsonb language plpgsql set search_path = '' as $$
declare v_customer_id uuid; v_rec_id uuid; v_campaign_id uuid; v_rec_status text;
begin
  select r.customer_id,r.id,r.campaign_id,r.status
    into v_customer_id,v_rec_id,v_campaign_id,v_rec_status
  from public.jobs j join public.campaign_recipients r
    on r.id=(j.payload->>'recipient_id')::uuid
  where j.id=p_job_id and j.type='campaign_send' and j.status='running'
    and j.lease_token=p_lease_token and j.lease_expires_at>now();
  if v_customer_id is null then raise exception 'job_lease_lost' using errcode='P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_customer_id::text,0));
  if v_rec_status<>'pending' then
    return public.prepare_campaign_send_with_engagement(
      p_job_id,p_lease_token,p_daily_limit,p_cooldown_hours);
  end if;
  if exists(select 1 from public.customer_marketing_restrictions
    where customer_id=v_customer_id and status='active') then
    update public.campaign_recipients set status='skipped',outcome_code='MARKETING_RESTRICTED'
      where id=v_rec_id and status='pending';
    update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
      lease_expires_at=null,last_error_code='MARKETING_RESTRICTED'
      where id=p_job_id and status='running' and lease_token=p_lease_token;
    if not exists(select 1 from public.campaign_recipients
      where campaign_id=v_campaign_id and status in ('pending','queued')) then
      update public.campaigns set status='completed',finished_at=now()
        where id=v_campaign_id and status in ('scheduled','running');
    end if;
    return jsonb_build_object('action','skipped','reason','MARKETING_RESTRICTED');
  end if;
  return public.prepare_campaign_send_with_engagement(
    p_job_id,p_lease_token,p_daily_limit,p_cooldown_hours);
end; $$;
revoke all on function public.prepare_campaign_send_with_restrictions(uuid,uuid,integer,integer)
  from public,anon,authenticated;
grant execute on function public.prepare_campaign_send_with_restrictions(uuid,uuid,integer,integer)
  to service_role;

create function public.preview_campaign_with_restrictions(
  p_id uuid,p_mode text,p_daily_limit integer,p_cooldown_hours integer
) returns jsonb language plpgsql set search_path = '' as $$
declare v_preview jsonb; v_topic text; v_segment_id uuid; v_blocked integer;
begin
  v_preview:=public.preview_campaign_with_engagement(
    p_id,p_mode,p_daily_limit,p_cooldown_hours);
  select relevance_topic,segment_id into v_topic,v_segment_id
    from public.campaigns where id=p_id;
  select count(*) into v_blocked from public.segment_customers sc
    join public.customers c on c.id=sc.customer_id
  where sc.segment_id=v_segment_id and c.status='active'
    and ((p_mode='mock' and c.is_test) or (p_mode='live' and not c.is_test))
    and (select e.decision from public.communication_consent_events e
      where e.customer_id=c.id and e.channel='whatsapp' and e.occurred_at<=now()
      order by e.occurred_at desc,e.id desc limit 1)='granted'
    and not exists(select 1 from public.messages m where m.customer_id=c.id
      and m.direction='outbound' and m.created_at>now()-make_interval(hours=>p_cooldown_hours))
    and not exists(select 1 from public.conversation_handoffs h
      join public.conversations co on co.id=h.conversation_id
      where co.customer_id=c.id and h.closed_at is null and h.reason='COMPLAINT')
    and (v_topic is null or exists(select 1 from public.customer_preferences p
      where p.customer_id=c.id and exists(select 1 from unnest(p.interests) i
        where lower(i)=v_topic)) or exists(select 1 from public.customer_memories cm
      where cm.customer_id=c.id and cm.status='active' and cm.kind='interest'
        and lower(cm.value #>> '{}')=v_topic))
    and exists(select 1 from public.customer_marketing_restrictions r
      where r.customer_id=c.id and r.status='active');
  return v_preview || jsonb_build_object('marketingRestrictedNow',v_blocked,
    'eligibleNow',greatest(0,(v_preview->>'eligibleNow')::integer-v_blocked));
end; $$;
revoke all on function public.preview_campaign_with_restrictions(uuid,text,integer,integer)
  from public,anon,authenticated;
grant execute on function public.preview_campaign_with_restrictions(uuid,text,integer,integer)
  to service_role;

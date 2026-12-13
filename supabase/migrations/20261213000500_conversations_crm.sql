-- Conversation ownership, unread state, lead lifecycle, and follow-up scheduling.
alter table public.conversations
  add column automation_mode text not null default 'auto'
    check (automation_mode in ('auto','human')),
  add column unread_count integer not null default 0 check (unread_count >= 0),
  add column last_message_at timestamptz,
  add column version bigint not null default 1 check (version > 0);

alter table public.leads
  add column version bigint not null default 1 check (version > 0),
  add column lost_at timestamptz,
  add column lost_reason text,
  add constraint leads_lost_details_check check (
    (status = 'lost' and lost_at is not null and nullif(btrim(lost_reason),'') is not null)
    or (status <> 'lost' and lost_at is null and lost_reason is null));

alter table public.follow_ups
  add column version bigint not null default 1 check (version > 0);

alter table public.lead_activities drop constraint lead_activities_activity_type_check;
alter table public.lead_activities add constraint lead_activities_activity_type_check
  check (activity_type in ('note','status_change','intent_change','assignment','follow_up'));

create index conversations_unread_idx on public.conversations(unread_count,updated_at desc)
  where unread_count > 0;
create index leads_status_updated_idx on public.leads(status,updated_at desc,id);

update public.conversations c set
  unread_count=(select count(*) from public.messages m
    where m.conversation_id=c.id and m.direction='inbound'),
  last_message_at=(select max(m.created_at) from public.messages m
    where m.conversation_id=c.id)
where exists(select 1 from public.messages m where m.conversation_id=c.id);

-- The same conversation row lock serializes incoming messages and read acknowledgements.
create function app_private.track_conversation_message() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.conversations set
    unread_count=unread_count+case when new.direction='inbound' then 1 else 0 end,
    last_message_at=greatest(coalesce(last_message_at,new.created_at),new.created_at),
    status=case when new.direction='inbound' then 'open' else status end,
    version=version+1
  where id=new.conversation_id;
  return new;
end; $$;
revoke all on function app_private.track_conversation_message() from public,anon,authenticated,service_role;
create trigger track_conversation_message_after_insert
after insert on public.messages for each row
execute function app_private.track_conversation_message();

-- Reject all automated outbound reservations while a human owns the conversation.
create function app_private.block_automated_takeover_send() returns trigger
language plpgsql set search_path = '' as $$
declare v_mode text;
begin
  if new.direction='outbound' and new.sender_type in ('ai','system') then
    select automation_mode into v_mode from public.conversations
      where id=new.conversation_id for update;
    if v_mode='human' then
      raise exception 'human_takeover_active' using errcode='P0001';
    end if;
  end if;
  return new;
end; $$;
revoke all on function app_private.block_automated_takeover_send() from public,anon,authenticated,service_role;
create trigger block_automated_takeover_before_insert
before insert on public.messages for each row
execute function app_private.block_automated_takeover_send();

create function app_private.enforce_agent_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_assignee uuid; v_role text;
begin
  if new.direction='outbound' and new.sender_type='agent' then
    select assigned_to into v_assignee from public.conversations
      where id=new.conversation_id for update;
    select role into v_role from public.staff_profiles
      where user_id=new.staff_user_id and status='active';
    if v_role is null or (v_role='agent' and v_assignee is not null
      and v_assignee<>new.staff_user_id) then
      raise exception 'assignment_required' using errcode='P0001';
    end if;
  end if;
  return new;
end; $$;
revoke all on function app_private.enforce_agent_assignment() from public,anon,authenticated,service_role;
create trigger enforce_agent_assignment_before_insert
before insert on public.messages for each row
execute function app_private.enforce_agent_assignment();

create function public.change_conversation(p_id uuid,p_actor uuid,p_expected_version bigint,
  p_action text,p_value text,p_reason text default null,p_summary text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_conversation public.conversations%rowtype; v_actor public.staff_profiles%rowtype;
  v_assignee public.staff_profiles%rowtype; v_handoff uuid;
begin
  select * into v_conversation from public.conversations where id=p_id for update;
  if not found then raise exception 'conversation_not_found' using errcode='P0002'; end if;
  if v_conversation.version<>p_expected_version then
    raise exception 'version_conflict' using errcode='P0001'; end if;
  select * into v_actor from public.staff_profiles where user_id=p_actor and status='active';
  if not found then raise exception 'staff_inactive' using errcode='P0001'; end if;
  if p_action='assign' then
    if v_actor.role<>'admin' then raise exception 'admin_required' using errcode='P0001'; end if;
    if p_value is not null then
      select * into v_assignee from public.staff_profiles
        where user_id=p_value::uuid and status='active';
      if not found then raise exception 'assignee_inactive' using errcode='P0001'; end if;
    end if;
    update public.conversations set assigned_to=p_value::uuid,version=version+1 where id=p_id;
  else
    if v_actor.role<>'admin' and v_conversation.assigned_to is distinct from p_actor then
      raise exception 'assignment_required' using errcode='P0001'; end if;
    if p_action='status' and p_value in ('open','closed') then
      if v_conversation.status=p_value then raise exception 'no_state_change' using errcode='P0001'; end if;
      update public.conversations set status=p_value,version=version+1 where id=p_id;
    elsif p_action='read' then
      update public.conversations set unread_count=0,version=version+1 where id=p_id;
    elsif p_action='takeover' then
      if v_conversation.automation_mode<>'auto' or
        nullif(btrim(p_reason),'') is null or nullif(btrim(p_summary),'') is null then
        raise exception 'invalid_takeover' using errcode='P0001'; end if;
      insert into public.conversation_handoffs(conversation_id,reason,summary,
        accepted_at,accepted_by)
      values(p_id,p_reason,p_summary,now(),p_actor) returning id into v_handoff;
      update public.conversations set automation_mode='human',status='open',
        version=version+1 where id=p_id;
    elsif p_action='return' then
      if v_conversation.automation_mode<>'human' then
        raise exception 'not_human_owned' using errcode='P0001'; end if;
      update public.conversation_handoffs set closed_at=now()
        where conversation_id=p_id and closed_at is null;
      if not found then raise exception 'handoff_missing' using errcode='P0001'; end if;
      update public.conversations set automation_mode='auto',version=version+1 where id=p_id;
    else
      raise exception 'invalid_action' using errcode='22023';
    end if;
  end if;
  return (select to_jsonb(c) from public.conversations c where c.id=p_id);
end; $$;

-- An agent may reply only to a conversation assigned to that agent. Admins may reply to any.
-- The existing message reservation performs consent and 24-hour window checks.
create function public.reserve_conversation_reply(p_conversation_id uuid,p_actor uuid,
  p_body text,p_send_key text,p_mode text,p_fingerprint text,p_phone_number_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_conversation public.conversations%rowtype; v_actor public.staff_profiles%rowtype;
  v_reserved jsonb; v_customer_id uuid;
begin
  select customer_id into v_customer_id from public.conversations
    where id=p_conversation_id;
  if v_customer_id is null then raise exception 'conversation_not_found' using errcode='P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_customer_id::text,0));
  select * into v_conversation from public.conversations
    where id=p_conversation_id for update;
  if not found then raise exception 'conversation_not_found' using errcode='P0002'; end if;
  select * into v_actor from public.staff_profiles where user_id=p_actor and status='active';
  if not found or (v_actor.role<>'admin' and v_conversation.assigned_to is distinct from p_actor) then
    raise exception 'assignment_required' using errcode='P0001'; end if;
  if v_conversation.status<>'open' then
    raise exception 'conversation_closed' using errcode='P0001'; end if;
  if v_conversation.business_phone_number_id<>p_phone_number_id then
    raise exception 'phone_number_mismatch' using errcode='P0001'; end if;
  v_reserved:=public.reserve_whatsapp_message(v_conversation.customer_id,
    v_conversation.business_phone_number_id,null,p_body,p_send_key,p_actor,p_mode,p_fingerprint);
  return v_reserved||jsonb_build_object('phone_number_id',v_conversation.business_phone_number_id);
end; $$;

create function public.record_uncertain_reply(p_message_id uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update public.messages set failure_code='UNCERTAIN'
    where id=p_message_id and direction='outbound' and provider_message_id is null
      and status='queued';
end; $$;

-- Block campaigns while takeover is active before creating a send reservation.
create function public.prepare_campaign_send_with_takeover(p_job_id uuid,p_lease_token uuid,
  p_daily_limit integer,p_cooldown_hours integer) returns jsonb
language plpgsql set search_path = '' as $$
declare v_rec_id uuid; v_campaign_id uuid; v_mode text; v_customer_id uuid;
begin
  select r.customer_id into v_customer_id from public.jobs j
    join public.campaign_recipients r on r.id=(j.payload->>'recipient_id')::uuid
    where j.id=p_job_id and j.status='running' and j.lease_token=p_lease_token
      and j.lease_expires_at>now();
  if v_customer_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(v_customer_id::text,0));
  end if;
  select r.id,r.campaign_id,c.automation_mode into v_rec_id,v_campaign_id,v_mode
    from public.jobs j
    join public.campaign_recipients r on r.id=(j.payload->>'recipient_id')::uuid
    join public.campaigns ca on ca.id=r.campaign_id
    join public.conversations c on c.customer_id=r.customer_id
      and c.business_phone_number_id=ca.phone_number_id
    where j.id=p_job_id and j.status='running' and j.lease_token=p_lease_token
      and j.lease_expires_at>now()
    for update of c;
  if v_mode='human' then
    update public.campaign_recipients set status='skipped',outcome_code='HUMAN_TAKEOVER'
      where id=v_rec_id and status='pending';
    update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
      lease_expires_at=null where id=p_job_id and status='running' and lease_token=p_lease_token;
    if not exists(select 1 from public.campaign_recipients where campaign_id=v_campaign_id
      and status in ('pending','queued')) then
      update public.campaigns set status='completed',finished_at=now()
        where id=v_campaign_id and status in ('scheduled','running');
    end if;
    return jsonb_build_object('action','skipped','reason','HUMAN_TAKEOVER');
  end if;
  return public.prepare_campaign_send(p_job_id,p_lease_token,p_daily_limit,p_cooldown_hours);
end; $$;
revoke all on function public.prepare_campaign_send_with_takeover(uuid,uuid,integer,integer)
  from public,anon,authenticated;
grant execute on function public.prepare_campaign_send_with_takeover(uuid,uuid,integer,integer)
  to service_role;

create function public.create_lead(p_customer_id uuid,p_campaign_recipient_id uuid,
  p_assignee uuid,p_intent text,p_actor uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_lead public.leads%rowtype; v_actor public.staff_profiles%rowtype;
begin
  select * into v_actor from public.staff_profiles where user_id=p_actor and status='active';
  if not found or (v_actor.role<>'admin' and p_assignee is distinct from p_actor) then
    raise exception 'assignment_required' using errcode='P0001'; end if;
  if p_intent not in ('unknown','low','medium','high') or
    not exists(select 1 from public.customers where id=p_customer_id and status='active') or
    (p_assignee is not null and not exists(select 1 from public.staff_profiles
      where user_id=p_assignee and status='active')) then
    raise exception 'invalid_lead' using errcode='P0001'; end if;
  insert into public.leads(customer_id,campaign_recipient_id,assigned_to,purchase_intent)
    values(p_customer_id,p_campaign_recipient_id,p_assignee,p_intent)
    returning * into v_lead;
  insert into public.lead_activities(lead_id,actor_id,activity_type,details)
    values(v_lead.id,p_actor,'status_change',jsonb_build_object('to','new'));
  return to_jsonb(v_lead);
end; $$;

create function public.change_lead(p_id uuid,p_actor uuid,p_expected_version bigint,
  p_action text,p_value text,p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_lead public.leads%rowtype; v_actor public.staff_profiles%rowtype;
  v_assignee public.staff_profiles%rowtype; v_type text; v_details jsonb;
begin
  select * into v_lead from public.leads where id=p_id for update;
  if not found then raise exception 'lead_not_found' using errcode='P0002'; end if;
  if v_lead.version<>p_expected_version then raise exception 'version_conflict' using errcode='P0001'; end if;
  select * into v_actor from public.staff_profiles where user_id=p_actor and status='active';
  if not found or (v_actor.role<>'admin' and v_lead.assigned_to is distinct from p_actor) then
    raise exception 'assignment_required' using errcode='P0001'; end if;
  if p_action='status' then
    if not ((v_lead.status='new' and p_value in ('contacted','lost')) or
      (v_lead.status='contacted' and p_value in ('qualified','lost')) or
      (v_lead.status='qualified' and p_value in ('converted','lost'))) then
      raise exception 'invalid_lead_transition' using errcode='P0001'; end if;
    if p_value='lost' and nullif(btrim(p_note),'') is null then
      raise exception 'lost_reason_required' using errcode='P0001'; end if;
    update public.leads set status=p_value,
      converted_at=case when p_value='converted' then now() else null end,
      lost_at=case when p_value='lost' then now() else null end,
      lost_reason=case when p_value='lost' then p_note else null end,
      version=version+1 where id=p_id;
    v_type:='status_change'; v_details:=jsonb_build_object('from',v_lead.status,'to',p_value);
  elsif p_action='intent' then
    if p_value not in ('unknown','low','medium','high') or
      p_value=v_lead.purchase_intent or v_lead.status in ('converted','lost') then
      raise exception 'invalid_intent_change' using errcode='P0001'; end if;
    update public.leads set purchase_intent=p_value,version=version+1 where id=p_id;
    v_type:='intent_change'; v_details:=jsonb_build_object('from',v_lead.purchase_intent,'to',p_value);
  elsif p_action='assign' then
    if v_actor.role<>'admin' then raise exception 'admin_required' using errcode='P0001'; end if;
    if p_value is not null then
      select * into v_assignee from public.staff_profiles
        where user_id=p_value::uuid and status='active';
      if not found then raise exception 'assignee_inactive' using errcode='P0001'; end if;
    end if;
    update public.leads set assigned_to=p_value::uuid,version=version+1 where id=p_id;
    v_type:='assignment'; v_details:=jsonb_build_object('from',v_lead.assigned_to,'to',p_value);
  elsif p_action='note' then
    if nullif(btrim(p_note),'') is null then raise exception 'note_required' using errcode='P0001'; end if;
    update public.leads set version=version+1 where id=p_id;
    v_type:='note'; v_details:='{}'::jsonb;
  else
    raise exception 'invalid_action' using errcode='22023';
  end if;
  insert into public.lead_activities(lead_id,actor_id,activity_type,notes,details)
    values(p_id,p_actor,v_type,case when p_action in ('note','status') then p_note else null end,v_details);
  return (select to_jsonb(l) from public.leads l where l.id=p_id);
end; $$;

create function public.create_follow_up(p_customer_id uuid,p_lead_id uuid,p_assignee uuid,
  p_reason text,p_due_at timestamptz,p_actor uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_follow_up public.follow_ups%rowtype; v_actor public.staff_profiles%rowtype;
begin
  select * into v_actor from public.staff_profiles where user_id=p_actor and status='active';
  if not found or (v_actor.role<>'admin' and p_assignee is distinct from p_actor) then
    raise exception 'assignment_required' using errcode='P0001'; end if;
  if p_due_at<=now() or nullif(btrim(p_reason),'') is null or
    not exists(select 1 from public.customers where id=p_customer_id and status='active') or
    (p_assignee is not null and not exists(select 1 from public.staff_profiles
      where user_id=p_assignee and status='active')) then
    raise exception 'invalid_follow_up' using errcode='P0001'; end if;
  insert into public.follow_ups(customer_id,lead_id,assigned_to,reason,due_at)
    values(p_customer_id,p_lead_id,p_assignee,p_reason,p_due_at)
    returning * into v_follow_up;
  if p_lead_id is not null then
    insert into public.lead_activities(lead_id,actor_id,activity_type,details)
      values(p_lead_id,p_actor,'follow_up',jsonb_build_object(
        'followUpId',v_follow_up.id,'action','scheduled','dueAt',p_due_at));
  end if;
  return to_jsonb(v_follow_up);
end; $$;

create function public.change_follow_up(p_id uuid,p_actor uuid,p_expected_version bigint,
  p_action text,p_due_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_follow_up public.follow_ups%rowtype; v_actor public.staff_profiles%rowtype;
begin
  select * into v_follow_up from public.follow_ups where id=p_id for update;
  if not found then raise exception 'follow_up_not_found' using errcode='P0002'; end if;
  if v_follow_up.version<>p_expected_version then raise exception 'version_conflict' using errcode='P0001'; end if;
  select * into v_actor from public.staff_profiles where user_id=p_actor and status='active';
  if not found or (v_actor.role<>'admin' and v_follow_up.assigned_to is distinct from p_actor) then
    raise exception 'assignment_required' using errcode='P0001'; end if;
  if v_follow_up.status<>'scheduled' then
    raise exception 'follow_up_terminal' using errcode='P0001'; end if;
  if p_action='reschedule' then
    if p_due_at is null or p_due_at<=now() then
      raise exception 'invalid_due_at' using errcode='P0001'; end if;
    update public.follow_ups set due_at=p_due_at,version=version+1 where id=p_id;
  elsif p_action in ('cancel','complete') then
    update public.follow_ups set status=case when p_action='cancel' then 'cancelled'
      else 'completed' end,finished_at=now(),version=version+1 where id=p_id;
  else
    raise exception 'invalid_action' using errcode='22023';
  end if;
  if v_follow_up.lead_id is not null then
    insert into public.lead_activities(lead_id,actor_id,activity_type,details)
      values(v_follow_up.lead_id,p_actor,'follow_up',jsonb_build_object(
        'followUpId',p_id,'action',p_action,'dueAt',p_due_at));
  end if;
  return (select to_jsonb(f) from public.follow_ups f where f.id=p_id);
end; $$;

revoke all on function public.change_conversation(uuid,uuid,bigint,text,text,text,text),
  public.reserve_conversation_reply(uuid,uuid,text,text,text,text,text),
  public.record_uncertain_reply(uuid),
  public.create_lead(uuid,uuid,uuid,text,uuid),
  public.change_lead(uuid,uuid,bigint,text,text,text),
  public.create_follow_up(uuid,uuid,uuid,text,timestamptz,uuid),
  public.change_follow_up(uuid,uuid,bigint,text,timestamptz)
  from public,anon,authenticated;
grant execute on function public.change_conversation(uuid,uuid,bigint,text,text,text,text),
  public.reserve_conversation_reply(uuid,uuid,text,text,text,text,text),
  public.record_uncertain_reply(uuid),
  public.create_lead(uuid,uuid,uuid,text,uuid),
  public.change_lead(uuid,uuid,bigint,text,text,text),
  public.create_follow_up(uuid,uuid,uuid,text,timestamptz,uuid),
  public.change_follow_up(uuid,uuid,bigint,text,timestamptz)
  to service_role;

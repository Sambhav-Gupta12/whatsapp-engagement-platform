-- Preserve the source-linked lead gate while admitting explicit subscriptions.
create or replace function app_private.record_engagement_lead(p_decision_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_decision public.engagement_decisions%rowtype; v_source public.messages%rowtype;
  v_lead public.leads%rowtype;
begin
  select * into v_decision from public.engagement_decisions where id=p_decision_id;
  select * into v_source from public.messages where id=v_decision.source_message_id
    and customer_id=v_decision.customer_id and direction='inbound';
  if not found or v_source.body !~* '(\mbuy(ing)?\M|\mpurchas(e|ing)\M|\morder(ing)?\M|\msubscrib(e|ing)\M|\msubscription\M|\mkharid\w*|खरीद|\mbook\M)'
    or v_source.body ~* '(\mnot\s+(buy|purchase|order|subscribe)|\mdo\s+not\s+want|\mrefund|\mcomplaint|\mif\M|\mmaybe\M|\mwould\M|\mcould\M|\mmight\M|\mconsidering\M|\mthinking\M|\mcan\s+i\s+(buy|purchase|order|subscribe|book))'
    then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_decision.customer_id::text,47001));
  select l.id into v_lead.id from public.leads l join public.lead_activities a
    on a.lead_id=l.id where l.customer_id=v_decision.customer_id
    and a.activity_type='system_evidence'
    and a.details->>'engagement_decision_id'=v_decision.id::text limit 1;
  if found then return v_lead.id; end if;
  select * into v_lead from public.leads where customer_id=v_decision.customer_id
    and status not in ('converted','lost') order by created_at,id limit 1 for update;
  if not found then
    if exists(select 1 from public.leads where customer_id=v_decision.customer_id
      and status in ('converted','lost')) then return null; end if;
    insert into public.leads(customer_id,campaign_recipient_id,purchase_intent,
      source_message_id,engagement_decision_id,attribution_method)
    values(v_decision.customer_id,v_source.inferred_campaign_recipient_id,'medium',
      v_source.id,v_decision.id,'engagement_decision') returning * into v_lead;
  end if;
  insert into public.lead_activities(lead_id,activity_type,details)
    select v_lead.id,'system_evidence',jsonb_build_object(
      'source_message_id',v_source.id,'engagement_decision_id',v_decision.id,
      'campaign_recipient_id',v_source.inferred_campaign_recipient_id)
    where not exists(select 1 from public.lead_activities a where a.lead_id=v_lead.id
      and a.activity_type='system_evidence'
      and a.details->>'engagement_decision_id'=v_decision.id::text);
  return v_lead.id;
end; $$;

create or replace function public.apply_automated_lead_qualification(p_lead_id uuid,
  p_source_message_id uuid,p_intent text,p_status text,p_evidence_ids uuid[])
returns boolean language plpgsql security definer set search_path='' as $$
declare v_lead public.leads%rowtype; v_source public.messages%rowtype;
begin
  select * into v_lead from public.leads where id=p_lead_id for update;
  if not found then return false; end if;
  select * into v_source from public.messages where id=p_source_message_id
    and direction='inbound' and customer_id=v_lead.customer_id;
  if not found or v_lead.assigned_to is not null or v_lead.version<>1
    or v_lead.status<>'new' or v_lead.source_message_id<>p_source_message_id
    or not p_source_message_id=any(p_evidence_ids)
    or p_intent not in ('medium','high') or p_status not in ('new','contacted')
    or v_source.body !~* '(\mbuy(ing)?\M|\mpurchas(e|ing)\M|\morder(ing)?\M|\msubscrib(e|ing)\M|\msubscription\M|\mkharid\w*|खरीद|\mbook\M)'
    or exists(select 1 from public.lead_activities where lead_id=p_lead_id and actor_id is not null)
    or exists(select 1 from public.messages where conversation_id=v_source.conversation_id
      and direction='inbound' and (created_at,id)>(v_source.created_at,v_source.id))
  then return false; end if;
  update public.leads set purchase_intent=p_intent,status=p_status,version=version+1
    where id=p_lead_id;
  insert into public.lead_activities(lead_id,activity_type,details)
    values(p_lead_id,'system_evidence',jsonb_build_object('source_message_id',p_source_message_id,
      'qualification',true,'intent',p_intent,'status',p_status));
  return true;
end; $$;

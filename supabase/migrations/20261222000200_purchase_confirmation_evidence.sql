-- Phase 14I.6: retain transactional lead reuse and source-linked evidence.
-- Admit affirmative ?would like to purchase? while retaining conditional would exclusions.
create or replace function app_private.record_engagement_lead(p_decision_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_decision public.engagement_decisions%rowtype; v_source public.messages%rowtype;
  v_lead public.leads%rowtype; v_body text;
begin
  select * into v_decision from public.engagement_decisions where id=p_decision_id;
  select * into v_source from public.messages where id=v_decision.source_message_id
    and customer_id=v_decision.customer_id and direction='inbound';
  v_body:=replace(v_source.body,chr(8217),chr(39));
  if not found or v_body !~* '(\mbuy(ing)?\M|\mpurchas(e|ing)\M|\morder(ing)?\M|\msubscrib(e|ing)\M|\msubscription\M|\m(?:kharid\w*|purchase)|खरीद|खरीदना|खरीदने|खरीदूंगा|खरीदूँगा|खरीदूंगी|खरीदूँगी|\mbook\M)'
    or v_body ~* '(\mnot\s+(buy|purchase|order|subscribe)|\mdo\s+not\s+want|\mrefund|\mcomplaint|\mif\M|\mmaybe\M|\mcould\M|\mmight\M|\mconsidering\M|\mthinking\M|\mcan\s+i\s+(buy|purchase|order|subscribe|book))'
    or v_body ~* '(नहीं|नही|अगर|शायद|कहा|\m(nahi|nahin|agar|shayad|said|says|quoted)\M)'
    or position(chr(34) in v_body)>0 or position('“' in v_body)>0
    or (v_body ~* '\mwould\M' and v_source.body !~* '\mwould\s+like\s+to\M')
    then return null; end if;
  if v_source.body !~* '(\mi (am interested in|want to|would like to|want|need|am ready to|will) (purchas(e|ing)|buy(ing)?|order(ing)?|book(ing)?|subscrib(e|ing)|a subscription)|\mi(''ve| have) decided to (purchase|buy|subscribe)|\mplease (help me )?(purchase|buy|order|book|subscribe)|\msign me up|\m(main|maine|mujhe) .*\m(kharidna|kharidne|subscribe|purchase).*(chahta|chahti|chahata|chahati|hai|hoon|hun|liya)|(?:मैं|मैंने|मुझे).*(?:खरीदना चाहता|खरीदना चाहती|खरीदने का फैसला|खरीदूंगा|खरीदूँगा|खरीदूंगी|खरीदूँगी))'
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


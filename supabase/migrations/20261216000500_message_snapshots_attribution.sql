-- Phase 7.5E. Historical rows remain nullable where original evidence is absent.
alter table public.messages
  add column sender_origin text check (sender_origin in
    ('direct_staff','manual_reply','campaign','automated_follow_up','autonomous_engagement')),
  add column follow_up_id uuid,
  add column engagement_decision_id uuid,
  add column reply_reference_provider_id text,
  add column reply_to_message_id uuid,
  add column inferred_campaign_recipient_id uuid,
  add column attribution_method text check (attribution_method in ('explicit_reply','recent_submitted')),
  add column attribution_evidence jsonb,
  add column provider_accepted_at timestamptz;
alter table public.engagement_decisions add constraint engagement_decisions_id_customer_unique unique(id,customer_id);
alter table public.follow_ups add constraint follow_ups_id_customer_unique unique(id,customer_id);
alter table public.messages
  add constraint messages_follow_up_customer_fk foreign key(follow_up_id,customer_id)
    references public.follow_ups(id,customer_id),
  add constraint messages_decision_customer_fk foreign key(engagement_decision_id,customer_id)
    references public.engagement_decisions(id,customer_id),
  add constraint messages_reply_customer_fk foreign key(reply_to_message_id,customer_id)
    references public.messages(id,customer_id),
  add constraint messages_inferred_campaign_customer_fk
    foreign key(inferred_campaign_recipient_id,customer_id)
    references public.campaign_recipients(id,customer_id),
  add constraint messages_attribution_shape check (
    (attribution_method is null and attribution_evidence is null)
    or (direction='inbound' and attribution_method is not null and attribution_evidence is not null)),
  add constraint messages_origin_direction check(sender_origin is null or direction='outbound');
create index messages_reply_reference_idx on public.messages(reply_reference_provider_id)
  where reply_reference_provider_id is not null;
create index messages_inferred_campaign_idx on public.messages(inferred_campaign_recipient_id)
  where inferred_campaign_recipient_id is not null;
create index messages_follow_up_idx on public.messages(follow_up_id)
  where follow_up_id is not null;
create index messages_decision_idx on public.messages(engagement_decision_id)
  where engagement_decision_id is not null;
create index messages_customer_history_idx on public.messages(customer_id,created_at desc,id);
create index messages_campaign_attribution_idx
  on public.messages(customer_id,provider_accepted_at desc,id)
  where campaign_recipient_id is not null and provider_accepted_at is not null;

alter table public.leads
  add column source_message_id uuid,
  add column engagement_decision_id uuid,
  add column attribution_method text check(attribution_method in
    ('explicit_reply','recent_submitted','staff_recorded','engagement_decision')),
  add constraint leads_source_customer_fk foreign key(source_message_id,customer_id)
    references public.messages(id,customer_id),
  add constraint leads_decision_customer_fk foreign key(engagement_decision_id,customer_id)
    references public.engagement_decisions(id,customer_id);
create index leads_source_message_idx on public.leads(source_message_id)
  where source_message_id is not null;
create index leads_decision_idx on public.leads(engagement_decision_id)
  where engagement_decision_id is not null;

create table public.message_snapshots(
  message_id uuid primary key references public.messages(id),
  snapshot_kind text not null check(snapshot_kind in ('text','template')),
  template_id uuid,
  provider_template_id text,
  template_name text,
  template_language text,
  template_category text,
  template_components jsonb,
  resolved_components jsonb,
  rendered_content jsonb,
  rendering_status text not null check(rendering_status in ('complete','partial','unavailable')),
  created_at timestamptz not null default now(),
  check ((snapshot_kind='text' and template_id is null and rendered_content is not null
      and rendering_status='complete') or snapshot_kind='template')
);
alter table public.message_snapshots enable row level security;
revoke all on public.message_snapshots from public,anon,authenticated;
grant select,insert on public.message_snapshots to service_role;
create function public.reject_snapshot_mutation() returns trigger
language plpgsql set search_path='' as $$
begin
  raise exception 'message_snapshot_immutable' using errcode='P0001';
end; $$;
create trigger message_snapshots_immutable before update or delete on public.message_snapshots
  for each row execute function public.reject_snapshot_mutation();
revoke all on function public.reject_snapshot_mutation() from public,anon,authenticated;

-- This is deliberately conservative: only text parameters and recognizable
-- textual components are rendered. Definitions and request values are retained
-- even when exact text cannot be established.
create function public.render_whatsapp_template(p_definition jsonb,p_values jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare v_component jsonb; v_request jsonb; v_param jsonb; v_button jsonb; v_hit text[];
  v_text text; v_rendered jsonb:='[]'::jsonb; v_status text:='complete';
  v_index integer; v_key text; v_value text; v_type text; v_buttons jsonb;
begin
  if jsonb_typeof(p_definition)<>'array' or jsonb_typeof(p_values)<>'array' then
    return jsonb_build_object('status','unavailable','content',null);
  end if;
  for v_component in select value from jsonb_array_elements(p_definition) loop
    v_type:=upper(coalesce(v_component->>'type',''));
    if v_type='BUTTONS' then
      v_buttons:='[]'::jsonb;
      if jsonb_typeof(v_component->'buttons')<>'array' then
        v_status:='partial';
        v_rendered:=v_rendered||jsonb_build_array(
          jsonb_build_object('type','BUTTONS','buttons',null));
        continue;
      end if;
      for v_button in select value from jsonb_array_elements(
        coalesce(v_component->'buttons','[]'::jsonb)) loop
        if v_button->>'text' is null or v_button->>'text' ~ '\{\{[^{}]+\}\}' then
          v_status:='partial';
        else
          v_buttons:=v_buttons||jsonb_build_array(v_button->>'text');
        end if;
      end loop;
      v_rendered:=v_rendered||jsonb_build_array(jsonb_build_object(
        'type','BUTTONS','buttons',v_buttons));
      continue;
    end if;
    if v_type not in ('BODY','HEADER','FOOTER') then
      v_status:='partial';
      v_rendered:=v_rendered||jsonb_build_array(
        jsonb_build_object('type',v_type,'text',null));
      continue;
    end if;
    v_text:=v_component->>'text';
    if v_text is null then
      v_status:='partial';
      v_rendered:=v_rendered||jsonb_build_array(
        jsonb_build_object('type',v_type,'text',null));
      continue;
    end if;
    v_request:=null;
    for v_param in select value from jsonb_array_elements(p_values) loop
      if upper(coalesce(v_param->>'type',''))=v_type then
        v_request:=v_param; exit;
      end if;
    end loop;
    for v_hit in select regexp_matches(v_text,'\{\{([^{}]+)\}\}','g') loop
      v_key:=btrim(v_hit[1]);
      v_value:=null;
      if v_key ~ '^[1-9][0-9]*$' and length(v_key)<=6 then
        v_index:=v_key::integer-1;
        v_param:=v_request->'parameters'->v_index;
        if v_param->>'type'='text' then v_value:=v_param->>'text'; end if;
      else
        for v_param in select value from
          jsonb_array_elements(case when jsonb_typeof(v_request->'parameters')='array'
            then v_request->'parameters' else '[]'::jsonb end) loop
          if coalesce(v_param->>'parameter_name',v_param->>'name')=v_key
            and v_param->>'type'='text' then
            v_value:=v_param->>'text'; exit;
          end if;
        end loop;
      end if;
      if v_value is null then
        v_status:='partial'; v_text:=null; exit;
      end if;
      v_text:=replace(v_text,'{{'||v_key||'}}',v_value);
    end loop;
    v_rendered:=v_rendered||jsonb_build_array(
      jsonb_build_object('type',v_type,'text',v_text));
  end loop;
  if jsonb_array_length(p_definition)=0 then v_status:='unavailable'; end if;
  return jsonb_build_object('status',v_status,'content',v_rendered);
end; $$;
revoke all on function public.render_whatsapp_template(jsonb,jsonb)
  from public,anon,authenticated;

create function public.capture_message_snapshot(p_message_id uuid,p_components jsonb,p_origin text,
  p_follow_up_id uuid default null,p_decision_id uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare v_message public.messages%rowtype; v_template public.whatsapp_templates%rowtype;
  v_render jsonb;
begin
  select * into v_message from public.messages where id=p_message_id for update;
  if not found or v_message.direction<>'outbound' then
    raise exception 'outbound_message_not_found' using errcode='P0002'; end if;
  if exists(select 1 from public.message_snapshots where message_id=p_message_id) then
    return; end if;
  if v_message.template_id is null then
    insert into public.message_snapshots(message_id,snapshot_kind,rendered_content,rendering_status)
      values(p_message_id,'text',jsonb_build_object('text',v_message.body),'complete');
  else
    select * into v_template from public.whatsapp_templates where id=v_message.template_id
      for share;
    v_render:=public.render_whatsapp_template(v_template.components,p_components);
    insert into public.message_snapshots(message_id,snapshot_kind,template_id,
      provider_template_id,template_name,template_language,template_category,
      template_components,resolved_components,rendered_content,rendering_status)
    values(p_message_id,'template',v_template.id,v_template.provider_template_id,
      v_template.name,v_template.language_code,v_template.category,v_template.components,
      p_components,v_render->'content',v_render->>'status');
  end if;
  update public.messages set sender_origin=p_origin,follow_up_id=p_follow_up_id,
    engagement_decision_id=p_decision_id where id=p_message_id;
end; $$;
revoke all on function public.capture_message_snapshot(uuid,jsonb,text,uuid,uuid)
  from public,anon,authenticated;

create function public.reserve_whatsapp_message_with_snapshot(
  p_customer_id uuid,p_phone_number_id text,p_template_id uuid,p_body text,
  p_send_key text,p_actor uuid,p_mode text,p_fingerprint text,
  p_business_account_id text,p_components jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_result jsonb;
begin
  if p_template_id is not null then
    perform 1 from public.whatsapp_templates where id=p_template_id for share;
  end if;
  v_result:=public.reserve_whatsapp_message_with_policy(p_customer_id,p_phone_number_id,
    p_template_id,p_body,p_send_key,p_actor,p_mode,p_fingerprint,p_business_account_id);
  if v_result->>'created'='true' then
    perform public.capture_message_snapshot((v_result->>'id')::uuid,p_components,'direct_staff');
  end if;
  return v_result||jsonb_build_object('components',p_components,
    'body',(select body from public.messages where id=(v_result->>'id')::uuid));
end; $$;
revoke all on function public.reserve_whatsapp_message_with_snapshot(uuid,text,uuid,text,text,uuid,text,text,text,jsonb)
  from public,anon,authenticated;
grant execute on function public.reserve_whatsapp_message_with_snapshot(uuid,text,uuid,text,text,uuid,text,text,text,jsonb)
  to service_role;
revoke execute on function public.reserve_whatsapp_message_with_policy(uuid,text,uuid,text,text,uuid,text,text,text)
  from service_role;

create function public.reserve_conversation_reply_with_snapshot(
  p_conversation_id uuid,p_actor uuid,p_body text,p_send_key text,p_mode text,
  p_fingerprint text,p_phone_number_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_result jsonb;
begin
  v_result:=public.reserve_conversation_reply(p_conversation_id,p_actor,p_body,p_send_key,
    p_mode,p_fingerprint,p_phone_number_id);
  if v_result->>'created'='true' then
    perform public.capture_message_snapshot((v_result->>'id')::uuid,'[]'::jsonb,'manual_reply');
  end if;
  return v_result;
end; $$;
revoke all on function public.reserve_conversation_reply_with_snapshot(uuid,uuid,text,text,text,text,text)
  from public,anon,authenticated;
grant execute on function public.reserve_conversation_reply_with_snapshot(uuid,uuid,text,text,text,text,text)
  to service_role;
revoke execute on function public.reserve_conversation_reply(uuid,uuid,text,text,text,text,text)
  from service_role;

create function public.prepare_campaign_send_with_snapshot(
  p_job_id uuid,p_lease_token uuid,p_daily_limit integer,p_cooldown_hours integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_result jsonb;
begin
  perform 1 from public.whatsapp_templates t
    join public.campaigns c on c.template_id=t.id
    join public.campaign_recipients r on r.campaign_id=c.id
    join public.jobs j on j.payload->>'recipient_id'=r.id::text
    where j.id=p_job_id for share of t;
  v_result:=public.prepare_campaign_send_with_policy(p_job_id,p_lease_token,
    p_daily_limit,p_cooldown_hours);
  if v_result->>'action'='send' then
    perform public.capture_message_snapshot((v_result->>'message_id')::uuid,
      v_result->'components','campaign');
  end if;
  return v_result;
end; $$;
revoke all on function public.prepare_campaign_send_with_snapshot(uuid,uuid,integer,integer)
  from public,anon,authenticated;
grant execute on function public.prepare_campaign_send_with_snapshot(uuid,uuid,integer,integer)
  to service_role;
revoke execute on function public.prepare_campaign_send_with_policy(uuid,uuid,integer,integer)
  from service_role;

create function public.prepare_engagement_follow_up_with_snapshot(
  p_job_id uuid,p_lease_token uuid,p_daily_limit integer,p_cooldown_hours integer,
  p_customer_daily_cap integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_result jsonb; v_follow_up_id uuid; v_decision_id uuid;
begin
  perform 1 from public.whatsapp_templates t
    join public.follow_ups f on f.engagement_template_id=t.id
    join public.jobs j on j.follow_up_id=f.id
    where j.id=p_job_id for share of t;
  v_result:=public.prepare_engagement_follow_up_with_policy(p_job_id,p_lease_token,
    p_daily_limit,p_cooldown_hours,p_customer_daily_cap);
  if v_result->>'action'='send' then
    select follow_up_id into v_follow_up_id from public.jobs where id=p_job_id;
    select id into v_decision_id from public.engagement_decisions
      where follow_up_id=v_follow_up_id order by created_at,id limit 1;
    if (select count(*) from public.engagement_decisions
      where follow_up_id=v_follow_up_id)<>1 then v_decision_id:=null; end if;
    perform public.capture_message_snapshot((v_result->>'message_id')::uuid,
      coalesce(v_result->'components','[]'::jsonb),'automated_follow_up',
      v_follow_up_id,v_decision_id);
  end if;
  return v_result;
end; $$;
revoke all on function public.prepare_engagement_follow_up_with_snapshot(uuid,uuid,integer,integer,integer)
  from public,anon,authenticated;
grant execute on function public.prepare_engagement_follow_up_with_snapshot(uuid,uuid,integer,integer,integer)
  to service_role;
revoke execute on function public.prepare_engagement_follow_up_with_policy(uuid,uuid,integer,integer,integer)
  from service_role;

-- API acceptance is separate from reservation and provider status timestamps.
create or replace function public.complete_whatsapp_send(
  p_message_id uuid,p_provider_message_id text,p_failure_code text)
returns void language plpgsql set search_path='' as $$
begin
  update public.messages set
    provider_message_id=coalesce(p_provider_message_id,provider_message_id),
    provider_accepted_at=case when p_provider_message_id is not null
      then coalesce(provider_accepted_at,now()) else provider_accepted_at end,
    status=case when p_provider_message_id is not null then
      case when status in ('read','delivered') then status else 'sent' end
      else 'failed' end,
    failed_at=case when p_provider_message_id is null then now() else failed_at end,
    failure_code=p_failure_code
  where id=p_message_id and direction='outbound' and status in ('queued','sent','delivered','read');
  if not found then raise exception 'outbound_message_not_found' using errcode='P0002'; end if;
end; $$;

-- An explicit reply is never replaced with inferred campaign evidence.
create function public.attribute_inbound_message() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_reference public.messages%rowtype; v_candidate public.messages%rowtype;
  v_count integer; v_window integer;
begin
  if new.direction<>'inbound' then return new; end if;
  select payload->>'reply_to_provider_message_id' into new.reply_reference_provider_id
    from public.webhook_events where dedupe_key='in:'||new.provider_message_id
    order by received_at desc limit 1;
  if new.reply_reference_provider_id is not null then
    select * into v_reference from public.messages
      where provider_message_id=new.reply_reference_provider_id
      and direction='outbound' and customer_id=new.customer_id
      and conversation_id=new.conversation_id;
    if found then
      new.reply_to_message_id:=v_reference.id;
      if v_reference.campaign_recipient_id is not null then
        new.inferred_campaign_recipient_id:=v_reference.campaign_recipient_id;
        new.attribution_method:='explicit_reply';
        new.attribution_evidence:=jsonb_build_object('provider_message_id',
          new.reply_reference_provider_id,'outbound_message_id',v_reference.id);
      end if;
    end if;
    return new;
  end if;
  v_window:=greatest(1,least(720,coalesce(nullif(current_setting(
    'app.campaign_attribution_hours',true),'')::integer,72)));
  select m.* into v_candidate from public.messages m
    where m.customer_id=new.customer_id and m.conversation_id=new.conversation_id
      and m.campaign_recipient_id is not null and m.provider_accepted_at is not null
      and m.provider_accepted_at<=new.provider_occurred_at
      and m.provider_accepted_at>=new.provider_occurred_at-make_interval(hours=>v_window)
      and m.status in ('sent','delivered','read')
      and m.failure_code is null
      and not exists(select 1 from public.messages prior
        where prior.direction='inbound'
          and prior.inferred_campaign_recipient_id=m.campaign_recipient_id)
    order by m.provider_accepted_at desc,m.id desc limit 1;
  if not found then return new; end if;
  select count(*) into v_count from public.messages m
    where m.customer_id=new.customer_id and m.conversation_id=new.conversation_id
      and m.campaign_recipient_id is not null
      and m.provider_accepted_at=v_candidate.provider_accepted_at
      and m.status in ('sent','delivered','read') and m.failure_code is null;
  if v_count<>1 then return new; end if;
  new.inferred_campaign_recipient_id:=v_candidate.campaign_recipient_id;
  new.attribution_method:='recent_submitted';
  new.attribution_evidence:=jsonb_build_object('outbound_message_id',v_candidate.id,
    'accepted_at',v_candidate.provider_accepted_at,'window_hours',v_window);
  return new;
end; $$;
create trigger messages_inbound_attribution before insert on public.messages
  for each row execute function public.attribute_inbound_message();
revoke all on function public.attribute_inbound_message() from public,anon,authenticated;

-- Resolve a delayed explicit context when the outbound provider ID is recorded.
create function public.resolve_inbound_reply_reference() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.direction='outbound' and new.provider_message_id is not null
    and old.provider_message_id is null then
    update public.messages inbound set
      reply_to_message_id=new.id,
      inferred_campaign_recipient_id=case when new.campaign_recipient_id is not null
        then new.campaign_recipient_id else inbound.inferred_campaign_recipient_id end,
      attribution_method=case when new.campaign_recipient_id is not null
        then 'explicit_reply' else inbound.attribution_method end,
      attribution_evidence=case when new.campaign_recipient_id is not null
        then jsonb_build_object('provider_message_id',new.provider_message_id,
          'outbound_message_id',new.id) else inbound.attribution_evidence end
    where inbound.direction='inbound'
      and inbound.customer_id=new.customer_id
      and inbound.conversation_id=new.conversation_id
      and inbound.reply_reference_provider_id=new.provider_message_id
      and inbound.reply_to_message_id is null;
  end if;
  return null;
end; $$;
create trigger messages_resolve_reply after update of provider_message_id on public.messages
  for each row execute function public.resolve_inbound_reply_reference();
revoke all on function public.resolve_inbound_reply_reference() from public,anon,authenticated;

create function public.validate_lead_attribution() returns trigger
language plpgsql set search_path='' as $$
declare v_source uuid; v_decision uuid;
begin
  if new.source_message_id is not null then
    select id into v_source from public.messages where id=new.source_message_id
      and customer_id=new.customer_id and direction='inbound';
    if v_source is null then raise exception 'invalid_lead_source' using errcode='P0001'; end if;
  end if;
  if new.engagement_decision_id is not null then
    select source_message_id into v_decision from public.engagement_decisions
      where id=new.engagement_decision_id and customer_id=new.customer_id;
    if v_decision is null or (new.source_message_id is not null
      and v_decision<>new.source_message_id) then
      raise exception 'invalid_lead_decision' using errcode='P0001'; end if;
  end if;
  return new;
end; $$;
create trigger leads_validate_attribution before insert or update of
  source_message_id,engagement_decision_id on public.leads
  for each row execute function public.validate_lead_attribution();
revoke all on function public.validate_lead_attribution() from public,anon,authenticated;

-- Phase 7.5H may call this after an evidence-backed decision; it never
-- replaces acquisition evidence already attached to a lead.
create function public.attribute_existing_lead(p_lead_id uuid,p_source_message_id uuid,
  p_decision_id uuid,p_campaign_recipient_id uuid,p_method text)
returns void language plpgsql security definer set search_path='' as $$
declare v_lead public.leads%rowtype; v_source public.messages%rowtype;
begin
  select * into v_lead from public.leads where id=p_lead_id for update;
  if not found then raise exception 'lead_not_found' using errcode='P0002'; end if;
  select * into v_source from public.messages where id=p_source_message_id
    and customer_id=v_lead.customer_id and direction='inbound';
  if not found then raise exception 'invalid_lead_source' using errcode='P0001'; end if;
  if p_campaign_recipient_id is not null and
    (v_source.inferred_campaign_recipient_id is distinct from p_campaign_recipient_id
      or v_source.attribution_method is distinct from p_method) then
    raise exception 'campaign_evidence_mismatch' using errcode='P0001'; end if;
  if v_lead.campaign_recipient_id is not null and p_campaign_recipient_id is not null
    and v_lead.campaign_recipient_id<>p_campaign_recipient_id then
    raise exception 'lead_campaign_already_attributed' using errcode='P0001'; end if;
  if p_decision_id is not null and not exists(
    select 1 from public.engagement_decisions where id=p_decision_id
      and customer_id=v_lead.customer_id and source_message_id=p_source_message_id) then
    raise exception 'decision_evidence_mismatch' using errcode='P0001'; end if;
  if v_lead.source_message_id is not null or v_lead.engagement_decision_id is not null
    or v_lead.attribution_method is not null then
    raise exception 'lead_already_attributed' using errcode='P0001'; end if;
  update public.leads set source_message_id=p_source_message_id,
    engagement_decision_id=p_decision_id,
    campaign_recipient_id=coalesce(campaign_recipient_id,p_campaign_recipient_id),
    attribution_method=p_method where id=p_lead_id;
end; $$;
revoke all on function public.attribute_existing_lead(uuid,uuid,uuid,uuid,text)
  from public,anon,authenticated;
grant execute on function public.attribute_existing_lead(uuid,uuid,uuid,uuid,text)
  to service_role;

-- Phase 7.5F: an uncertain reservation must never be retried automatically.
alter table public.messages add column submission_outcome text
  check (submission_outcome in ('reserved','accepted','rejected','uncertain')),
  add column outcome_recorded_at timestamptz,
  add column outcome_reason_code text;
update public.messages set submission_outcome=case
    when provider_accepted_at is not null then 'accepted'
    when failure_code='UNCERTAIN' then 'uncertain'
    when status='failed' then 'rejected' else 'reserved' end,
  outcome_recorded_at=coalesce(provider_accepted_at,failed_at,created_at),
  outcome_reason_code=failure_code where direction='outbound';
create index messages_uncertain_worklist_idx on public.messages(outcome_recorded_at,id)
  where submission_outcome='uncertain';
-- A worker can crash after committing a reservation. Sweep only old, still
-- unlinked reservations; this never issues another provider request.
create function public.sweep_stale_outbound_reservations() returns integer
language plpgsql set search_path='' as $$
declare v_count integer;
begin
  update public.messages set submission_outcome='uncertain',outcome_recorded_at=now(),
    outcome_reason_code='RESERVATION_EXPIRED',failure_code='UNCERTAIN'
    where direction='outbound' and status='queued' and provider_message_id is null
      and submission_outcome is distinct from 'uncertain'
      and created_at<now()-interval '2 minutes';
  get diagnostics v_count=row_count;
  return v_count;
end; $$;
revoke all on function public.sweep_stale_outbound_reservations()
  from public,anon,authenticated;
grant execute on function public.sweep_stale_outbound_reservations() to service_role;
create table public.message_reconciliations(
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id),
  actor_id uuid not null references public.staff_profiles(user_id),
  resolution text not null check(resolution in ('accepted','rejected')),
  evidence text not null check(length(btrim(evidence))>=8),
  provider_message_id text,
  created_at timestamptz not null default now()
);
alter table public.message_reconciliations enable row level security;
revoke all on public.message_reconciliations from public,anon,authenticated;
grant select,insert on public.message_reconciliations to service_role;

create or replace function public.complete_whatsapp_send(
  p_message_id uuid,p_provider_message_id text,p_failure_code text)
returns void language plpgsql set search_path='' as $$
declare v_message public.messages%rowtype;
begin
  select * into v_message from public.messages where id=p_message_id
    and direction='outbound' for update;
  if not found then raise exception 'outbound_message_not_found' using errcode='P0002'; end if;
  if p_provider_message_id is not null then
    if v_message.provider_message_id is not null and
      v_message.provider_message_id<>p_provider_message_id then
      raise exception 'provider_id_conflict' using errcode='P0001'; end if;
    update public.messages set provider_message_id=p_provider_message_id,
      provider_accepted_at=coalesce(provider_accepted_at,now()),
      submission_outcome='accepted',outcome_recorded_at=now(),outcome_reason_code=null,
      failure_code=case when status='failed' then failure_code else null end,
      status=case when status in ('delivered','read','failed') then status else 'sent' end,
      sent_at=coalesce(sent_at,now()) where id=p_message_id;
  elsif v_message.provider_message_id is null and v_message.submission_outcome is distinct from 'accepted' then
    update public.messages set submission_outcome=case when p_failure_code='UNCERTAIN'
        then 'uncertain' else 'rejected' end,
      outcome_recorded_at=now(),outcome_reason_code=p_failure_code,
      failure_code=p_failure_code,
      status=case when p_failure_code='UNCERTAIN' then status else 'failed' end,
      failed_at=case when p_failure_code='UNCERTAIN' then failed_at else now() end
      where id=p_message_id and submission_outcome is distinct from 'uncertain';
  end if;
end; $$;

-- Operators can close an unresolved reservation as a confirmed rejection only
-- with recorded external evidence. No operation here performs a send.
create function public.reconcile_uncertain_message(p_message_id uuid,
  p_actor uuid,p_resolution text,p_provider_message_id text,p_evidence text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_message public.messages%rowtype;
begin
  if not exists(select 1 from public.staff_profiles where user_id=p_actor
      and status='active' and role='admin') then
    raise exception 'admin_required' using errcode='P0001'; end if;
  if p_resolution not in ('accepted','rejected') or length(btrim(coalesce(p_evidence,'')))<8
    or (p_resolution='accepted' and nullif(btrim(coalesce(p_provider_message_id,'')),'') is null)
    or (p_resolution='rejected' and p_provider_message_id is not null) then
    raise exception 'evidence_required' using errcode='P0001'; end if;
  select * into v_message from public.messages where id=p_message_id for update;
  if not found or v_message.submission_outcome<>'uncertain' then
    raise exception 'uncertain_message_not_found' using errcode='P0002'; end if;
  if p_resolution='accepted' then
    perform public.complete_whatsapp_send(p_message_id,p_provider_message_id,null);
  else
    update public.messages set submission_outcome='rejected',status='failed',
      failed_at=now(),outcome_recorded_at=now(),outcome_reason_code='RECONCILED_REJECTION',
      failure_code='RECONCILED_REJECTION' where id=p_message_id;
  end if;
  insert into public.message_reconciliations(message_id,actor_id,resolution,evidence,provider_message_id)
    values(p_message_id,p_actor,p_resolution,left(p_evidence,500),p_provider_message_id);
  return (select to_jsonb(m) from public.messages m where m.id=p_message_id);
end; $$;
revoke all on function public.reconcile_uncertain_message(uuid,uuid,text,text,text)
  from public,anon,authenticated;
grant execute on function public.reconcile_uncertain_message(uuid,uuid,text,text,text)
  to service_role;

create or replace function public.record_uncertain_reply(p_message_id uuid) returns void
language plpgsql set search_path='' as $$
begin
  perform public.complete_whatsapp_send(p_message_id,null,'UNCERTAIN');
end; $$;

-- Campaign and follow-up finalizers share the same monotonic outcome recorder.
create or replace function public.finish_campaign_send(p_job_id uuid,p_lease_token uuid,
  p_message_id uuid,p_provider_id text,p_outcome text) returns void
language plpgsql set search_path = '' as $$
declare v_rec_id uuid; v_campaign_id uuid;
begin
  select campaign_recipient_id into v_rec_id from public.messages where id=p_message_id
    and send_key='campaign:'||(select payload->>'recipient_id' from public.jobs where id=p_job_id);
  if v_rec_id is null then raise exception 'message_not_found' using errcode='P0002'; end if;
  select campaign_id into v_campaign_id from public.campaign_recipients where id=v_rec_id;
  -- Provider outcome is durable even if the lease expired while the request was in flight.
  if p_provider_id is not null then
    perform public.complete_whatsapp_send(p_message_id,p_provider_id,null);
    update public.campaign_recipients set status='submitted',outcome_code=null where id=v_rec_id;
  else
    perform public.complete_whatsapp_send(p_message_id,null,p_outcome);
    update public.campaign_recipients set status=case when p_outcome='UNCERTAIN' then 'uncertain' else 'failed' end,
      outcome_code=p_outcome where id=v_rec_id and status<>'submitted';
  end if;
  update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
    lease_expires_at=null where id=p_job_id and status='running' and lease_token=p_lease_token;
  if not exists(select 1 from public.campaign_recipients where campaign_id=v_campaign_id
    and status in ('pending','queued')) then
    update public.campaigns set status='completed',finished_at=now()
      where id=v_campaign_id and status='running';
  end if;
end; $$;
create or replace function public.finish_engagement_follow_up(p_job_id uuid,p_lease_token uuid,
  p_message_id uuid,p_provider_id text,p_outcome text) returns void
language plpgsql set search_path = '' as $$
declare v_follow_up public.follow_ups%rowtype;
begin
  select f.* into v_follow_up from public.jobs j join public.follow_ups f on f.id=j.follow_up_id
    where j.id=p_job_id and j.type='engagement_follow_up';
  if not found or not exists(select 1 from public.messages where id=p_message_id
    and send_key='engagement-follow-up:'||v_follow_up.id::text) then
    raise exception 'message_not_found' using errcode='P0002'; end if;
  if p_provider_id is not null then
    perform public.complete_whatsapp_send(p_message_id,p_provider_id,null);
  elsif p_outcome='UNCERTAIN' then
    perform public.complete_whatsapp_send(p_message_id,null,'UNCERTAIN');
  else
    perform public.complete_whatsapp_send(p_message_id,null,coalesce(p_outcome,'PROVIDER_REJECTED'));
  end if;
  update public.follow_ups set status=case when p_provider_id is not null then 'completed' else 'skipped' end,
    finished_at=now(),version=version+1 where id=v_follow_up.id
      and (status='scheduled' or (p_provider_id is not null and status in ('skipped','cancelled')));
  update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
    lease_expires_at=null,last_error_code=p_outcome
    where id=p_job_id and status='running' and lease_token=p_lease_token;
end; $$;


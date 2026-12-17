-- Associate automated tasks with the same eligible active lead selection used by
-- engagement lead evidence. The lead evidence function may run later in the
-- decision transaction, so its activity completes the association.
create function app_private.assign_engagement_follow_up_lead() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.engagement_source_message_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.customer_id::text,47001));
  select id into new.lead_id from public.leads
    where customer_id=new.customer_id and status not in ('converted','lost')
    order by created_at,id limit 1;
  return new;
end; $$;
create trigger assign_engagement_follow_up_lead_before_insert
before insert on public.follow_ups for each row
execute function app_private.assign_engagement_follow_up_lead();
revoke all on function app_private.assign_engagement_follow_up_lead()
from public,anon,authenticated,service_role;

create function app_private.link_engagement_evidence_follow_up() returns trigger
language plpgsql set search_path='' as $$
declare v_decision uuid; v_source uuid; v_customer uuid;
begin
  if new.activity_type<>'system_evidence' then return new; end if;
  v_decision:=nullif(new.details->>'engagement_decision_id','')::uuid;
  v_source:=nullif(new.details->>'source_message_id','')::uuid;
  if v_decision is null or v_source is null then return new; end if;
  select customer_id into v_customer from public.leads
    where id=new.lead_id and status not in ('converted','lost');
  if v_customer is null then return new; end if;
  update public.follow_ups f set lead_id=new.lead_id
    from public.engagement_decisions d
    where d.id=v_decision and d.follow_up_id=f.id
      and d.source_message_id=v_source and d.customer_id=v_customer
      and f.customer_id=v_customer and f.engagement_source_message_id=v_source
      and f.status='scheduled';
  return new;
end; $$;
create trigger link_engagement_evidence_follow_up_after_insert
after insert on public.lead_activities for each row
execute function app_private.link_engagement_evidence_follow_up();
revoke all on function app_private.link_engagement_evidence_follow_up()
from public,anon,authenticated,service_role;

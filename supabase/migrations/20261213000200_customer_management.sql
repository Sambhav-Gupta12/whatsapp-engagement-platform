create table public.customer_preferences (
  customer_id uuid primary key references public.customers(id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb check (jsonb_typeof(preferences) = 'object'),
  interests text[] not null default '{}'::text[],
  updated_at timestamptz not null default now(),
  check (array_position(interests, null) is null)
);

create table public.customer_activities (
  id bigint generated always as identity primary key,
  customer_id uuid not null references public.customers(id),
  actor_id uuid references public.staff_profiles(user_id),
  activity_type text not null check (activity_type in ('created','updated','archived','restored','imported','tagged','segmented','consent_granted','opted_out','preferences_updated')),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index customer_activities_history_idx on public.customer_activities(customer_id, created_at desc, id desc);
create index customers_list_idx on public.customers(status, created_at desc, id);
create index customers_name_search_idx on public.customers(lower(display_name) text_pattern_ops);
create index customer_preferences_interests_idx on public.customer_preferences using gin(interests);

alter table public.customer_preferences enable row level security;
alter table public.customer_activities enable row level security;
revoke all on public.customer_preferences, public.customer_activities from public, anon, authenticated, service_role;
revoke all on sequence public.customer_activities_id_seq from public, anon, authenticated, service_role;
grant select, insert, update on public.customer_preferences to service_role;
grant select, insert on public.customer_activities to service_role;
grant usage on sequence public.customer_activities_id_seq to service_role;

create trigger set_updated_at before update on public.customer_preferences
for each row execute function app_private.set_updated_at();

-- Mutations are transactional RPCs. The service role is the only executable role.
create function public.save_customer(
  p_id uuid, p_phone_e164 text, p_display_name text, p_preferred_language text,
  p_status text, p_is_test boolean, p_preferences jsonb, p_interests text[],
  p_tags text[], p_actor uuid, p_activity text
) returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text;
  v_tag_id uuid;
begin
  if p_id is null then
    insert into public.customers(phone_e164, display_name, preferred_language, status, is_test)
    values (p_phone_e164, p_display_name, p_preferred_language, coalesce(p_status, 'active'), coalesce(p_is_test, false))
    returning id into v_id;
  else
    update public.customers
    set phone_e164 = coalesce(p_phone_e164, phone_e164),
        display_name = coalesce(p_display_name, display_name),
        preferred_language = p_preferred_language,
        status = coalesce(p_status, status),
        is_test = coalesce(p_is_test, is_test)
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'customer_not_found' using errcode = 'P0002'; end if;
  end if;

  if p_preferences is not null or p_interests is not null then
    insert into public.customer_preferences(customer_id, preferences, interests)
    values(v_id, coalesce(p_preferences, '{}'::jsonb), coalesce(p_interests, '{}'::text[]))
    on conflict(customer_id) do update
    set preferences = coalesce(p_preferences, customer_preferences.preferences),
        interests = coalesce(p_interests, customer_preferences.interests);
  end if;

  if p_tags is not null then
    delete from public.customer_tags where customer_id = v_id;
    foreach v_name in array p_tags loop
      insert into public.tags(name) values(v_name) on conflict do nothing;
      select id into v_tag_id from public.tags where lower(btrim(name)) = lower(btrim(v_name));
      insert into public.customer_tags(customer_id, tag_id) values(v_id, v_tag_id);
    end loop;
  end if;

  insert into public.customer_activities(customer_id, actor_id, activity_type, details)
  values(v_id, p_actor, p_activity, '{}'::jsonb);
  return v_id;
end;
$$;

create function public.record_customer_consent(
  p_customer_id uuid, p_decision text, p_source text, p_evidence_reference text,
  p_occurred_at timestamptz, p_actor uuid
) returns bigint
language plpgsql
set search_path = ''
as $$
declare v_id bigint;
begin
  insert into public.communication_consent_events
    (customer_id, decision, source, evidence_reference, occurred_at, recorded_by)
  values(p_customer_id, p_decision, p_source, p_evidence_reference, p_occurred_at, p_actor)
  returning id into v_id;
  insert into public.customer_activities(customer_id, actor_id, activity_type, details)
  values(p_customer_id, p_actor, case when p_decision = 'revoked' then 'opted_out' else 'consent_granted' end,
    jsonb_build_object('consent_event_id', v_id));
  return v_id;
end;
$$;

create function public.set_customer_segments(
  p_customer_id uuid, p_segment_ids uuid[], p_actor uuid
) returns void
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.customers where id = p_customer_id;
  if not found then raise exception 'customer_not_found' using errcode = 'P0002'; end if;
  delete from public.segment_customers where customer_id = p_customer_id;
  insert into public.segment_customers(customer_id, segment_id)
  select p_customer_id, unnest(p_segment_ids);
  insert into public.customer_activities(customer_id, actor_id, activity_type, details)
  values(p_customer_id, p_actor, 'segmented', jsonb_build_object('segment_ids', p_segment_ids));
end;
$$;

revoke all on function public.save_customer(uuid,text,text,text,text,boolean,jsonb,text[],text[],uuid,text)
  from public, anon, authenticated;
revoke all on function public.record_customer_consent(uuid,text,text,text,timestamptz,uuid)
  from public, anon, authenticated;
revoke all on function public.set_customer_segments(uuid,uuid[],uuid)
  from public, anon, authenticated;
grant execute on function public.save_customer(uuid,text,text,text,text,boolean,jsonb,text[],text[],uuid,text)
  to service_role;
grant execute on function public.record_customer_consent(uuid,text,text,text,timestamptz,uuid)
  to service_role;
grant execute on function public.set_customer_segments(uuid,uuid[],uuid) to service_role;

create function public.list_customers(
  p_page integer, p_page_size integer, p_search text, p_status text,
  p_tag text, p_segment_id uuid, p_interest text, p_consent text,
  p_sort text, p_order text, p_id uuid default null
) returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  v_sort text;
  v_order text;
  v_result jsonb;
begin
  v_sort := case p_sort
    when 'name' then 'display_name'
    when 'phone' then 'phone_e164'
    when 'updated_at' then 'updated_at'
    else 'created_at' end;
  v_order := case when p_order = 'asc' then 'asc' else 'desc' end;
  execute format($query$
    with matched as (
      select c.id, c.phone_e164, c.display_name, c.preferred_language,
             c.status, c.is_test, c.created_at, c.updated_at,
             coalesce(cp.preferences, '{}'::jsonb) as preferences,
             coalesce(cp.interests, '{}'::text[]) as interests,
             coalesce((select array_agg(t.name order by t.name)
               from public.customer_tags ct join public.tags t on t.id = ct.tag_id
               where ct.customer_id = c.id), '{}'::text[]) as tags,
             coalesce((select array_agg(sc.segment_id order by sc.segment_id)
               from public.segment_customers sc where sc.customer_id = c.id), '{}'::uuid[]) as segment_ids,
             coalesce((select ce.decision from public.communication_consent_events ce
               where ce.customer_id = c.id and ce.channel = 'whatsapp'
                 and ce.occurred_at <= now()
               order by ce.occurred_at desc, ce.id desc limit 1), 'unknown') as consent_status
      from public.customers c
      left join public.customer_preferences cp on cp.customer_id = c.id
      where ($9 is null or c.id = $9)
        and ($1 is null or c.display_name ilike '%%' || $1 || '%%' or c.phone_e164 like '%%' || $1 || '%%')
        and ($2 is null or c.status = $2)
        and ($3 is null or exists (
          select 1 from public.customer_tags ct join public.tags t on t.id = ct.tag_id
          where ct.customer_id = c.id and lower(t.name) = lower($3)))
        and ($4 is null or exists (
          select 1 from public.segment_customers sc where sc.customer_id = c.id and sc.segment_id = $4))
        and ($5 is null or $5 = any(cp.interests))
    ), filtered as (
      select * from matched where ($6 is null or consent_status = $6)
    )
    select jsonb_build_object(
      'total', (select count(*) from filtered),
      'items', coalesce((select jsonb_agg(to_jsonb(page_rows)) from (
        select * from filtered order by %s %s, id %s limit $7 offset $8
      ) page_rows), '[]'::jsonb)
    )
  $query$, v_sort, v_order, v_order)
  into v_result
  using p_search, p_status, p_tag, p_segment_id, p_interest, p_consent,
        p_page_size, (p_page - 1) * p_page_size, p_id;
  return v_result;
end;
$$;

revoke all on function public.list_customers(integer,integer,text,text,text,uuid,text,text,text,text,uuid)
 from public, anon, authenticated;
grant execute on function public.list_customers(integer,integer,text,text,text,uuid,text,text,text,text,uuid)
 to service_role;

create function public.archive_customer(p_id uuid, p_actor uuid) returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.customers set status = 'archived' where id = p_id;
  if not found then raise exception 'customer_not_found' using errcode = 'P0002'; end if;
  insert into public.customer_activities(customer_id, actor_id, activity_type)
  values(p_id, p_actor, 'archived');
end;
$$;
revoke all on function public.archive_customer(uuid,uuid) from public, anon, authenticated;
grant execute on function public.archive_customer(uuid,uuid) to service_role;

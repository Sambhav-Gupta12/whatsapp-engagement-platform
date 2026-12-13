begin;

insert into auth.users(id,email)
values ('aa000000-0000-4000-8000-000000000011','phase2-admin@example.invalid');
insert into public.staff_profiles(user_id, display_name, role)
values ('aa000000-0000-4000-8000-000000000011','Phase 2 Admin','admin');
insert into public.segments(id, name)
values ('30000000-0000-4000-8000-000000000011','Phase 2 Segment');

set local role service_role;
do $$
declare
  v_customer uuid;
  v_result jsonb;
  v_event bigint;
begin
  v_customer := public.save_customer(
    null, '+12025550191', 'Fictional Customer', 'en', 'active', true,
    '{"contact_time":"morning"}'::jsonb, array['sample'],
    array['Interested'], 'aa000000-0000-4000-8000-000000000011', 'imported'
  );
  if exists (select from public.communication_consent_events where customer_id = v_customer) then
    raise exception 'Imported customer unexpectedly has consent';
  end if;
  begin
    perform public.save_customer(
      null, '+12025550191', 'Duplicate', null, 'active', true,
      '{}'::jsonb, '{}'::text[], '{}'::text[],
      'aa000000-0000-4000-8000-000000000011', 'imported'
    );
    raise exception 'Duplicate phone accepted';
  exception when unique_violation then null;
  end;
  perform public.set_customer_segments(
    v_customer, array['30000000-0000-4000-8000-000000000011']::uuid[],
    'aa000000-0000-4000-8000-000000000011'
  );
  v_event := public.record_customer_consent(
    v_customer, 'granted', 'web_form', 'fictional-receipt',
    '2026-01-01T00:00:00Z', 'aa000000-0000-4000-8000-000000000011'
  );
  perform public.record_customer_consent(
    v_customer, 'revoked', 'customer_request', 'fictional-request',
    '2026-01-01T01:00:00Z', 'aa000000-0000-4000-8000-000000000011'
  );
  v_result := public.list_customers(1,25,null,'active','Interested',
    '30000000-0000-4000-8000-000000000011','sample','revoked',
    'name','asc',v_customer);
  if (v_result ->> 'total')::int <> 1 then
    raise exception 'Customer filters or opt-out state failed: %', v_result;
  end if;
  if (select count(*) from public.customer_activities where customer_id = v_customer) <> 4 then
    raise exception 'Customer history missing';
  end if;
  perform public.archive_customer(v_customer, 'aa000000-0000-4000-8000-000000000011');
  if (select status from public.customers where id = v_customer) <> 'archived' then
    raise exception 'Archive failed';
  end if;
end;
$$;
reset role;

set local role authenticated;
set local request.jwt.claim.sub = 'aa000000-0000-4000-8000-000000000011';
set local request.jwt.claims = '{"sub":"aa000000-0000-4000-8000-000000000011","role":"authenticated"}';
do $$
begin
  begin
    perform * from public.customer_activities;
    raise exception 'Customer history exposed to authenticated role';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.list_customers(1,25,null,null,null,null,null,null,'name','asc',null);
    raise exception 'Customer list exposed to authenticated role';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
rollback;

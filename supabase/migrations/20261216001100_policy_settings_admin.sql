-- Versioned, audited administrator updates to the existing dispatch policy row.
alter table public.communication_policy_settings
  add column version integer not null default 1 check (version > 0);

create table public.communication_policy_settings_audit (
  id bigint generated always as identity primary key,
  actor uuid not null references public.staff_profiles(user_id),
  old_settings jsonb not null,
  new_settings jsonb not null,
  changed_at timestamptz not null default now()
);
alter table public.communication_policy_settings_audit enable row level security;
revoke all on public.communication_policy_settings_audit from public, anon, authenticated, service_role;

create function public.update_communication_policy_settings(
  p_actor uuid, p_expected_version integer, p_timezone text, p_days smallint[],
  p_start time, p_end time, p_cooldown integer, p_customer_cap integer,
  p_proactive_cap integer, p_operational_cap integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_old public.communication_policy_settings%rowtype;
  v_new public.communication_policy_settings%rowtype;
begin
  if not exists (select 1 from public.staff_profiles where user_id = p_actor
    and status = 'active' and role = 'admin') then
    raise exception 'ADMIN_REQUIRED' using errcode = 'P0001';
  end if;
  select * into v_old from public.communication_policy_settings where singleton = true for update;
  if not found then raise exception 'SETTINGS_MISSING' using errcode = 'P0002'; end if;
  if v_old.version <> p_expected_version then
    raise exception 'VERSION_CONFLICT' using errcode = 'P0001';
  end if;
  if p_timezone is null or p_days is null or p_start is null or p_end is null
    or p_cooldown is null or p_customer_cap is null or p_proactive_cap is null
    or p_operational_cap is null then
    raise exception 'INVALID_SETTINGS' using errcode = '22023';
  end if;
  update public.communication_policy_settings set
    default_timezone = p_timezone, default_contact_days = p_days,
    default_contact_start = p_start, default_contact_end = p_end,
    proactive_cooldown_hours = p_cooldown,
    proactive_customer_daily_cap = p_customer_cap,
    proactive_daily_cap = p_proactive_cap,
    operational_daily_cap = p_operational_cap,
    version = version + 1, updated_at = now()
    where singleton = true returning * into v_new;
  insert into public.communication_policy_settings_audit(actor, old_settings, new_settings)
    values (p_actor, to_jsonb(v_old) - 'singleton', to_jsonb(v_new) - 'singleton');
  return to_jsonb(v_new) - 'singleton';
end; $$;
revoke all on function public.update_communication_policy_settings(
  uuid,integer,text,smallint[],time,time,integer,integer,integer,integer
) from public, anon, authenticated;
grant execute on function public.update_communication_policy_settings(
  uuid,integer,text,smallint[],time,time,integer,integer,integer,integer
) to service_role;

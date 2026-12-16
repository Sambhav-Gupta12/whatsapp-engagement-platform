begin;
insert into auth.users(id,email) values
 ('aa000000-0000-4000-8000-0000000000d1','settings-admin@example.invalid'),
 ('aa000000-0000-4000-8000-0000000000d2','settings-agent@example.invalid');
insert into public.staff_profiles(user_id,display_name,role) values
 ('aa000000-0000-4000-8000-0000000000d1','Settings Admin','admin'),
 ('aa000000-0000-4000-8000-0000000000d2','Settings Agent','agent');
do $$
declare v jsonb;
begin
  v := public.update_communication_policy_settings(
    'aa000000-0000-4000-8000-0000000000d1',1,'Asia/Kolkata',
    array[1,2,3,4,5]::smallint[],'10:00','19:00',24,3,900,1000);
  if (v->>'version')::integer <> 2 or v->>'default_timezone' <> 'Asia/Kolkata' then
    raise exception 'settings update did not persist'; end if;
  if (select count(*) from public.communication_policy_settings_audit) <> 1 then
    raise exception 'settings audit missing'; end if;
  begin
    perform public.update_communication_policy_settings(
      'aa000000-0000-4000-8000-0000000000d1',1,'UTC',
      array[1]::smallint[],'09:00','17:00',24,3,900,1000);
    raise exception 'version conflict accepted' using errcode = 'XX000';
  exception when sqlstate 'P0001' then null; end;
  begin
    perform public.update_communication_policy_settings(
      'aa000000-0000-4000-8000-0000000000d2',2,'UTC',
      array[1]::smallint[],'09:00','17:00',24,3,900,1000);
    raise exception 'agent update accepted' using errcode = 'XX000';
  exception when sqlstate 'P0001' then null; end;
  begin
    perform public.update_communication_policy_settings(
      'aa000000-0000-4000-8000-0000000000d1',2,'UTC',
      array[1]::smallint[],'19:00','09:00',24,3,900,1000);
    raise exception 'invalid contact window accepted';
  exception when check_violation then null; end;
  if (select version from public.communication_policy_settings where singleton) <> 2 then
    raise exception 'rejected update changed version'; end if;
end $$;
rollback;

-- Migration 007 must retain historical values and allow both writer paths.
do $$ begin
  if (select count(*) from public.lead_activities
      where lead_id='70000000-0000-4000-8000-000000000071'
        and details->>'historical'=activity_type)<>5 then
    raise exception 'historical lead activity lost or changed';
  end if;
  if (select count(distinct activity_type) from public.lead_activities
      where lead_id='70000000-0000-4000-8000-000000000071')<>5 then
    raise exception 'historical lead activity type lost';
  end if;
end $$;

do $$ declare v_lead jsonb;
begin
  v_lead:=public.change_lead('70000000-0000-4000-8000-000000000071',
    '10000000-0000-4000-8000-000000000071',1,'note',null,'Post-upgrade note');
  perform public.create_follow_up('20000000-0000-4000-8000-000000000071',
    '70000000-0000-4000-8000-000000000071',
    '10000000-0000-4000-8000-000000000071','Post-upgrade follow-up',
    now()+interval '1 day','10000000-0000-4000-8000-000000000071');
  if not exists(select 1 from public.lead_activities
      where lead_id='70000000-0000-4000-8000-000000000071'
        and activity_type='note' and notes='Post-upgrade note')
    or not exists(select 1 from public.lead_activities
      where lead_id='70000000-0000-4000-8000-000000000071'
        and activity_type='follow_up' and details->>'action'='scheduled') then
    raise exception 'post-upgrade lead activity writer failed';
  end if;
  begin
    insert into public.lead_activities(lead_id,activity_type) values
      ('70000000-0000-4000-8000-000000000071','unsupported');
    raise exception 'unsupported lead activity type accepted';
  exception when check_violation then null;
  end;
end $$;

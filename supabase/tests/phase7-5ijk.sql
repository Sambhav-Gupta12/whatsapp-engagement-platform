begin;
do $$ begin
 if not exists(select 1 from information_schema.tables where table_name='recurring_campaigns')
   then raise exception 'missing recurrence'; end if;
 if has_function_privilege('authenticated','public.get_operational_status(integer)','EXECUTE')
   then raise exception 'operations exposed to clients'; end if;
end $$;
insert into public.jobs(id,type,idempotency_key,payload,status,attempts,
 max_attempts,finished_at,last_error_code)
values('70000000-0000-4000-8000-000000000081','test_job','operations-test',
 '{"raw":"private"}','failed',1,1,now(),'raw secret');
do $$ declare v_state jsonb;
begin
 v_state:=public.get_operational_status(10);
 if v_state::text like '%private%' or v_state::text like '%raw secret%'
   or v_state#>>'{jobs,0,last_error_code}'<>'UNCLASSIFIED'
   or v_state->'counts'='[]'::jsonb then
   raise exception 'operational output not sanitized: %',v_state; end if;
end $$;
rollback;

begin;
insert into auth.users(id,email) values
 ('aa000000-0000-4000-8000-000000000061','phase6-admin@example.invalid'),
 ('aa000000-0000-4000-8000-000000000062','phase6-agent@example.invalid');
insert into public.staff_profiles(user_id,display_name,role) values
 ('aa000000-0000-4000-8000-000000000061','Phase 6 Admin','admin'),
 ('aa000000-0000-4000-8000-000000000062','Phase 6 Agent','agent');
set local role service_role;
do $$
declare v_article jsonb;
begin
  begin
    perform public.save_knowledge_article(null,'price_info','en','Pricing',
      'The fictional product costs 100 units.','approved-price-sheet',
      'aa000000-0000-4000-8000-000000000062');
    raise exception 'Agent created a knowledge article';
  exception when sqlstate 'P0001' then null;
  end;
  v_article:=public.save_knowledge_article(null,'price_info','en','Pricing',
    'The fictional product costs 100 units.','approved-price-sheet',
    'aa000000-0000-4000-8000-000000000061');
  if v_article->>'status'<>'draft' or (v_article->>'version')::bigint<>1 then
    raise exception 'Draft article not created'; end if;
  v_article:=public.change_knowledge_article((v_article->>'id')::uuid,
    'aa000000-0000-4000-8000-000000000061',1,'verify');
  if v_article->>'status'<>'verified' or v_article->>'verified_at' is null then
    raise exception 'Article verification failed'; end if;
  v_article:=public.save_knowledge_article((v_article->>'id')::uuid,
    'price_info','en','Pricing','The fictional product costs 110 units.',
    'revised-price-sheet','aa000000-0000-4000-8000-000000000061',2);
  if v_article->>'status'<>'draft' or v_article->>'verified_at' is not null then
    raise exception 'Editing did not revoke verification'; end if;
  begin
    perform public.change_knowledge_article((v_article->>'id')::uuid,
      'aa000000-0000-4000-8000-000000000061',2,'verify');
    raise exception 'Stale verification accepted';
  exception when sqlstate 'P0001' then null;
  end;
  v_article:=public.change_knowledge_article((v_article->>'id')::uuid,
    'aa000000-0000-4000-8000-000000000061',3,'verify');
  if not exists(select 1 from public.knowledge_articles where id=(v_article->>'id')::uuid
      and status='verified') then raise exception 'Verified article not persisted'; end if;
  v_article:=public.change_knowledge_article((v_article->>'id')::uuid,
    'aa000000-0000-4000-8000-000000000061',4,'archive');
  if v_article->>'status'<>'archived' or v_article->>'verified_by' is not null then
    raise exception 'Archiving did not revoke verification'; end if;
end $$;
rollback;

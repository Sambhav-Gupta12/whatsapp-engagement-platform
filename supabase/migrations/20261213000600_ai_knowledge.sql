-- Verified business facts are the only knowledge articles exposed to AI.
alter table public.knowledge_articles
  add column version bigint not null default 1 check (version > 0);

create function public.save_knowledge_article(
  p_id uuid,p_article_key text,p_language text,p_title text,p_body text,
  p_source_reference text,p_actor uuid,p_expected_version bigint default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_article public.knowledge_articles%rowtype;
begin
  if not exists(select 1 from public.staff_profiles
    where user_id=p_actor and status='active' and role='admin') then
    raise exception 'admin_required' using errcode='P0001';
  end if;
  if p_language not in ('en','hi','hinglish') or
    p_article_key !~ '^[a-z0-9_]{2,80}$' or
    length(btrim(p_title)) not between 1 and 200 or
    length(btrim(p_body)) not between 1 and 10000 or
    length(btrim(p_source_reference)) not between 1 and 500 then
    raise exception 'invalid_article' using errcode='22023';
  end if;
  if p_id is null then
    insert into public.knowledge_articles(article_key,language,title,body,source_reference)
    values(p_article_key,p_language,p_title,p_body,p_source_reference)
    returning * into v_article;
  else
    select * into v_article from public.knowledge_articles where id=p_id for update;
    if not found then raise exception 'article_not_found' using errcode='P0002'; end if;
    if v_article.version is distinct from p_expected_version or v_article.status='archived' then
      raise exception 'version_conflict' using errcode='P0001'; end if;
    update public.knowledge_articles set article_key=p_article_key,language=p_language,
      title=p_title,body=p_body,source_reference=p_source_reference,
      status='draft',verified_by=null,verified_at=null,version=version+1
      where id=p_id returning * into v_article;
  end if;
  return to_jsonb(v_article);
end; $$;

create function public.change_knowledge_article(
  p_id uuid,p_actor uuid,p_expected_version bigint,p_action text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_article public.knowledge_articles%rowtype;
begin
  if not exists(select 1 from public.staff_profiles
    where user_id=p_actor and status='active' and role='admin') then
    raise exception 'admin_required' using errcode='P0001'; end if;
  select * into v_article from public.knowledge_articles where id=p_id for update;
  if not found then raise exception 'article_not_found' using errcode='P0002'; end if;
  if v_article.version<>p_expected_version then
    raise exception 'version_conflict' using errcode='P0001'; end if;
  if p_action='verify' and v_article.status='draft' then
    update public.knowledge_articles set status='verified',verified_by=p_actor,
      verified_at=now(),version=version+1 where id=p_id returning * into v_article;
  elsif p_action='archive' and v_article.status in ('draft','verified') then
    update public.knowledge_articles set status='archived',verified_by=null,
      verified_at=null,version=version+1 where id=p_id returning * into v_article;
  else
    raise exception 'invalid_article_transition' using errcode='P0001';
  end if;
  return to_jsonb(v_article);
end; $$;

revoke all on function public.save_knowledge_article(uuid,text,text,text,text,text,uuid,bigint),
  public.change_knowledge_article(uuid,uuid,bigint,text)
  from public,anon,authenticated;
grant execute on function public.save_knowledge_article(uuid,text,text,text,text,text,uuid,bigint),
  public.change_knowledge_article(uuid,uuid,bigint,text)
  to service_role;

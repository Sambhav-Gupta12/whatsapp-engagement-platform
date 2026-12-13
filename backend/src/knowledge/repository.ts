import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { HttpError } from '../shared/errors.ts';
import type { z } from 'zod';
import { verifiedArticle, type VerifiedArticle } from './validation.ts';
import type { knowledgeInput, knowledgeList } from './validation.ts';

function unwrap<T>(result: { data: T; error: { code?: string } | null }): T {
  if (result.error) {
    if (result.error.code === 'P0002')
      throw new HttpError(404, 'NOT_FOUND', 'Knowledge article not found');
    if (result.error.code === 'P0001')
      throw new HttpError(
        409,
        'STATE_CONFLICT',
        'Knowledge article state conflict',
      );
    if (result.error.code === '23505')
      throw new HttpError(
        409,
        'DUPLICATE',
        'Knowledge article key and language already exist',
      );
    throw new HttpError(
      503,
      'DATABASE_UNAVAILABLE',
      'Knowledge articles are temporarily unavailable',
    );
  }
  return result.data;
}

export class KnowledgeRepository {
  private readonly db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }

  async list(input: z.output<typeof knowledgeList>) {
    const start = (input.page - 1) * input.pageSize;
    let query = this.db
      .from('knowledge_articles')
      .select(
        'id,article_key,language,title,source_reference,status,verified_by,verified_at,version,created_at,updated_at',
        { count: 'exact' },
      );
    if (input.status) query = query.eq('status', input.status);
    if (input.language) query = query.eq('language', input.language);
    const result = await query
      .order('updated_at', { ascending: false })
      .range(start, start + input.pageSize - 1);
    if (result.error) unwrap(result);
    return { items: result.data ?? [], total: result.count ?? 0 };
  }

  async get(id: string) {
    const result = await this.db
      .from('knowledge_articles')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    const article = unwrap(result);
    if (!article)
      throw new HttpError(404, 'NOT_FOUND', 'Knowledge article not found');
    return article;
  }

  async save(
    input: z.output<typeof knowledgeInput>,
    actor: string,
    id?: string,
  ) {
    return unwrap(
      await this.db.rpc('save_knowledge_article', {
        p_id: id ?? null,
        p_article_key: input.articleKey,
        p_language: input.language,
        p_title: input.title,
        p_body: input.body,
        p_source_reference: input.sourceReference,
        p_actor: actor,
        p_expected_version: input.expectedVersion ?? null,
      }),
    );
  }

  async change(
    id: string,
    actor: string,
    expectedVersion: number,
    action: 'verify' | 'archive',
  ) {
    return unwrap(
      await this.db.rpc('change_knowledge_article', {
        p_id: id,
        p_actor: actor,
        p_expected_version: expectedVersion,
        p_action: action,
      }),
    );
  }

  async verified(): Promise<VerifiedArticle[]> {
    const result = await this.db
      .from('knowledge_articles')
      .select(
        'id,article_key,language,title,body,source_reference,status,version',
      )
      .eq('status', 'verified')
      .order('updated_at', { ascending: false })
      .limit(100);
    const rows = unwrap(result);
    const parsed = verifiedArticle.array().safeParse(rows);
    if (!parsed.success)
      throw new HttpError(
        503,
        'KNOWLEDGE_INVALID',
        'Verified knowledge is invalid',
      );
    return parsed.data;
  }
}

export function createKnowledgeRepository(url: string, secretKey: string) {
  return new KnowledgeRepository(
    createClient(url, secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      db: { retry: false },
    }),
  );
}

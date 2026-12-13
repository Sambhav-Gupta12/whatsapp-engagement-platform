import { z } from 'zod';

export const languageSchema = z.enum(['en', 'hi', 'hinglish']);
export const knowledgeInput = z.strictObject({
  articleKey: z.string().regex(/^[a-z0-9_]{2,80}$/),
  language: languageSchema,
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10000),
  sourceReference: z.string().trim().min(1).max(500),
  expectedVersion: z.number().int().positive().optional(),
});
export const knowledgeAction = z.strictObject({
  expectedVersion: z.number().int().positive(),
});
export const knowledgeList = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(['draft', 'verified', 'archived']).optional(),
  language: languageSchema.optional(),
});
export const knowledgeId = z.uuid();

export const verifiedArticle = z.strictObject({
  id: z.uuid(),
  article_key: z.string(),
  language: languageSchema,
  title: z.string(),
  body: z.string(),
  source_reference: z.string(),
  status: z.literal('verified'),
  version: z.number().int().positive(),
});
export type VerifiedArticle = z.output<typeof verifiedArticle>;

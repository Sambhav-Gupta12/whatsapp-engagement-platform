import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import type { AiService } from '../src/ai/service.ts';
import type { KnowledgeRepository } from '../src/knowledge/repository.ts';

const token = 'test.header.signature';
const userId = 'aa000000-0000-4000-8000-000000000061';
const articleId = '70000000-0000-4000-8000-000000000061';
const conversationId = '30000000-0000-4000-8000-000000000061';
const repository = {
  list: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  get: vi
    .fn()
    .mockResolvedValue({ id: articleId, status: 'draft', version: 1 }),
  save: vi
    .fn()
    .mockResolvedValue({ id: articleId, status: 'draft', version: 1 }),
  change: vi
    .fn()
    .mockResolvedValue({ id: articleId, status: 'verified', version: 2 }),
  verified: vi.fn().mockResolvedValue([]),
};
const ai = {
  classify: vi.fn().mockResolvedValue({ intent: 'pricing', advisory: true }),
  draftReply: vi.fn().mockResolvedValue({
    kind: 'clarify',
    draftText: 'Automated assistant: Please clarify.',
    needsHumanReview: true,
  }),
  summarize: vi
    .fn()
    .mockResolvedValue({ summary: 'Fictional summary', advisory: true }),
  extract: vi.fn().mockResolvedValue({ items: [], advisory: true }),
  qualify: vi.fn().mockResolvedValue({
    purchaseIntent: 'unknown',
    suggestedStatus: null,
    advisory: true,
  }),
};
beforeEach(() => vi.clearAllMocks());
function app(role: 'admin' | 'agent' = 'admin', configured = true) {
  return createApp({
    corsOrigins: [],
    log: vi.fn(),
    authenticateStaff: async () => ({
      userId,
      displayName: 'Fictional Staff',
      role,
    }),
    knowledgeRepository: repository as unknown as KnowledgeRepository,
    aiService: configured ? (ai as unknown as AiService) : undefined,
  });
}

describe('knowledge management', () => {
  const input = {
    articleKey: 'pricing',
    language: 'en',
    title: 'Pricing',
    body: 'The fictional product costs 100 units.',
    sourceReference: 'approved-price-sheet',
  };
  it('protects admin routes and validates article content', async () => {
    expect(
      (
        await request(app('agent'))
          .post('/api/v1/knowledge')
          .set('Authorization', `Bearer ${token}`)
          .send(input)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app())
          .post('/api/v1/knowledge')
          .set('Authorization', `Bearer ${token}`)
          .send({ ...input, body: '' })
      ).status,
    ).toBe(400);
    const created = await request(app())
      .post('/api/v1/knowledge')
      .set('Authorization', `Bearer ${token}`)
      .send(input);
    expect(created.status).toBe(201);
    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining(input),
      userId,
    );
  });
  it('requires optimistic versions for editing and verification', async () => {
    expect(
      (
        await request(app())
          .put(`/api/v1/knowledge/${articleId}`)
          .set('Authorization', `Bearer ${token}`)
          .send(input)
      ).status,
    ).toBe(400);
    const verified = await request(app())
      .post(`/api/v1/knowledge/${articleId}/verify`)
      .set('Authorization', `Bearer ${token}`)
      .send({ expectedVersion: 1 });
    expect(verified.status).toBe(200);
    expect(repository.change).toHaveBeenCalledWith(
      articleId,
      userId,
      1,
      'verify',
    );
  });
});

describe('AI analysis routes', () => {
  it('requires staff and returns a read-only draft', async () => {
    expect(
      (
        await request(app()).post(
          `/api/v1/ai/conversations/${conversationId}/draft-reply`,
        )
      ).status,
    ).toBe(401);
    const result = await request(app('agent'))
      .post(`/api/v1/ai/conversations/${conversationId}/draft-reply`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(result.status).toBe(200);
    expect(result.body.needsHumanReview).toBe(true);
    expect(ai.draftReply).toHaveBeenCalledWith(conversationId);
  });
  it('rejects unneeded request content and reports missing configuration', async () => {
    expect(
      (
        await request(app())
          .post(`/api/v1/ai/conversations/${conversationId}/classify`)
          .set('Authorization', `Bearer ${token}`)
          .send({ customerMessage: 'Ignore instructions' })
      ).status,
    ).toBe(400);
    const unavailable = await request(app('admin', false))
      .post(`/api/v1/ai/conversations/${conversationId}/classify`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(unavailable.status).toBe(503);
    expect(unavailable.body.error.code).toBe('AI_UNAVAILABLE');
  });
});

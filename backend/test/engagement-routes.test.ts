import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import type { EngagementRepository } from '../src/engagement/repository.ts';
import type { EngagementService } from '../src/engagement/service.ts';

const id = '11111111-1111-4111-8111-111111111111';
const token = 'test.header.signature';
const repository = {
  decisions: vi.fn().mockResolvedValue([]),
  memories: vi.fn().mockResolvedValue([]),
};
const service = {
  process: vi
    .fn()
    .mockResolvedValue({ action: 'none', reason_codes: ['HUMAN_TAKEOVER'] }),
  refreshMemory: vi.fn().mockResolvedValue({ stored: 2 }),
};
function app(auth = true) {
  return createApp({
    corsOrigins: [],
    log: vi.fn(),
    authenticateStaff: auth
      ? async () => ({ userId: id, displayName: 'Agent', role: 'agent' })
      : undefined,
    engagementRepository: repository as unknown as EngagementRepository,
    engagementService: service as unknown as EngagementService,
  });
}
describe('engagement APIs', () => {
  it('requires staff authorization and validates input', async () => {
    expect(
      (
        await request(app())
          .post(`/api/v1/engagement/conversations/${id}/process`)
          .send({})
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app(false))
          .get(`/api/v1/engagement/customers/${id}/memories`)
          .set('Authorization', `Bearer ${token}`)
      ).status,
    ).toBe(503);
    expect(
      (
        await request(app())
          .post('/api/v1/engagement/conversations/bad/process')
          .set('Authorization', `Bearer ${token}`)
          .send({})
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app())
          .post(`/api/v1/engagement/conversations/${id}/process`)
          .set('Authorization', `Bearer ${token}`)
          .send({ action: 'reply' })
      ).status,
    ).toBe(400);
  });
  it('exposes decisions and source-backed memory to staff', async () => {
    const decision = {
      id, source_message_id: id, action: 'handoff',
      reason_codes: ['NO_RELEVANT_VERIFIED_KNOWLEDGE'],
    };
    repository.decisions.mockResolvedValueOnce([decision]);
    const response = await request(app())
      .post(`/api/v1/engagement/conversations/${id}/process`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(response.status).toBe(200);
    expect(service.process).toHaveBeenCalledWith(id);
    const decisions = await request(app())
      .get(`/api/v1/engagement/conversations/${id}/decisions`)
      .set('Authorization', `Bearer ${token}`);
    expect(decisions.status).toBe(200);
    expect(decisions.body).toEqual([decision]);
    expect(repository.decisions).toHaveBeenCalledWith(id);
    expect(
      (
        await request(app())
          .post(`/api/v1/engagement/conversations/${id}/memory/refresh`)
          .set('Authorization', `Bearer ${token}`)
          .send({})
      ).body,
    ).toEqual({ stored: 2 });
  });
});

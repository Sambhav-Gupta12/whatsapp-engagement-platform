import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import { pollFair } from '../src/shared/fair-poller.ts';
import type { CampaignRepository } from '../src/campaigns/repository.ts';
import type { WhatsAppRepository } from '../src/whatsapp/repository.ts';

const adminId = '10000000-0000-4000-8000-000000000081';
const agentId = '10000000-0000-4000-8000-000000000082';
const customerId = '40000000-0000-4000-8000-000000000081';
const recurringId = '80000000-0000-4000-8000-000000000081';
const body = {
  name: 'Daily chairs',
  segmentId: '20000000-0000-4000-8000-000000000081',
  templateId: '30000000-0000-4000-8000-000000000081',
  parameterMap: { '1': 'display_name', '2': 'current_interest' },
  relevanceTopic: 'chairs',
  dailyTime: '09:00',
  timezone: 'Asia/Kolkata',
  maxRecipients: 500,
};

function app() {
  const campaigns = {
    saveRecurring: vi.fn().mockResolvedValue({ id: recurringId }),
    recurringList: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    recurringGet: vi.fn().mockResolvedValue({ id: recurringId }),
    recurringOccurrences: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    recurringStatus: vi
      .fn()
      .mockResolvedValue({ id: recurringId, status: 'paused' }),
  };
  const whatsapp = {
    operationalStatus: vi
      .fn()
      .mockResolvedValue({ counts: [], jobs: [], uncertainOutcomes: 0 }),
    reserve: vi.fn().mockResolvedValue({ id: recurringId, created: false }),
    reconcile: vi.fn(),
  };
  const server = createApp({
    corsOrigins: [],
    log: vi.fn(),
    authenticateStaff: async (token) => ({
      userId: token.startsWith('agent') ? agentId : adminId,
      displayName: 'Fictional staff',
      role: token.startsWith('agent') ? 'agent' : 'admin',
    }),
    campaigns: {
      repository: campaigns as unknown as CampaignRepository,
      mode: 'mock',
      dailyLimit: 1000,
      cooldownHours: 24,
    },
    whatsapp: {
      repository: whatsapp as unknown as WhatsAppRepository,
      phoneNumberId: '12345',
      mode: 'mock',
    },
  });
  return { server, campaigns, whatsapp };
}
const auth = (token = 'admin.header.signature') => ({
  Authorization: `Bearer ${token}`,
});

describe('Phase 7.5I/J API and fairness', () => {
  it('protects recurring configuration and validates its timezone and target', async () => {
    const h = app();
    await request(h.server)
      .post('/api/v1/campaigns/recurring')
      .set(auth('agent.header.signature'))
      .send(body)
      .expect(403);
    await request(h.server)
      .post('/api/v1/campaigns/recurring')
      .set(auth())
      .send({ ...body, timezone: '../unsafe' })
      .expect(400);
    await request(h.server)
      .post('/api/v1/campaigns/recurring')
      .set(auth())
      .send(body)
      .expect(201, { id: recurringId });
    expect(h.campaigns.saveRecurring).toHaveBeenCalledWith(
      expect.objectContaining({ maxRecipients: 500 }),
      adminId,
    );
  });

  it('protects operational status and returns bounded server data', async () => {
    const h = app();
    await request(h.server).get('/api/v1/admin/operations').expect(401);
    await request(h.server)
      .get('/api/v1/admin/operations')
      .set(auth('agent.header.signature'))
      .expect(403);
    await request(h.server)
      .get('/api/v1/admin/operations?limit=101')
      .set(auth())
      .expect(400);
    const result = await request(h.server)
      .get('/api/v1/admin/operations?limit=10')
      .set(auth())
      .expect(200);
    expect(result.body).toEqual({ counts: [], jobs: [], uncertainOutcomes: 0 });
    expect(h.whatsapp.operationalStatus).toHaveBeenCalledWith(10);
    await request(h.server)
      .post(`/api/v1/whatsapp/outcomes/${recurringId}/reconcile`)
      .set(auth('agent.header.signature'))
      .send({ resolution: 'rejected', evidence: 'Provider dashboard receipt' })
      .expect(403);
    expect(h.whatsapp.reconcile).not.toHaveBeenCalled();
  });

  it('limits outbound sends per actor without limiting another actor', async () => {
    const h = app();
    for (let i = 0; i < 20; i++)
      await request(h.server)
        .post('/api/v1/whatsapp/messages')
        .set(auth())
        .set('Idempotency-Key', `limit-test-${i}`)
        .send({ type: 'text', customerId, body: 'Hello' })
        .expect(200);
    const limited = await request(h.server)
      .post('/api/v1/whatsapp/messages')
      .set(auth())
      .set('Idempotency-Key', 'limit-test-over')
      .send({ type: 'text', customerId, body: 'Hello' })
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    await request(h.server)
      .post('/api/v1/whatsapp/messages')
      .set(auth('agent.header.signature'))
      .set('Idempotency-Key', 'limit-test-agent')
      .send({ type: 'text', customerId, body: 'Hello' })
      .expect(200);
  });

  it('rotates across six saturated queues and skips a failing poll', async () => {
    const counts = Array(6).fill(0) as number[];
    const polls = counts.map((_, index) => async () => {
      counts[index]!++;
      return true;
    });
    let offset = 0;
    for (let i = 0; i < 60; i++) {
      const result = await pollFair(polls, offset, () => {
        throw new Error('unexpected');
      });
      offset = result.nextOffset;
    }
    expect(counts).toEqual([10, 10, 10, 10, 10, 10]);
    const onError = vi.fn();
    const result = await pollFair(
      [
        async () => {
          throw new Error('offline');
        },
        async () => true,
      ],
      0,
      onError,
    );
    expect(result).toEqual({ handled: true, nextOffset: 0 });
    expect(onError).toHaveBeenCalledOnce();
  });
});

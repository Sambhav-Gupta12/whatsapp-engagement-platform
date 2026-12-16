import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import type { ConversationRepository } from '../src/conversations/repository.ts';
import type { CrmRepository } from '../src/crm/repository.ts';
import {
  MockWhatsAppClient,
  WhatsAppApiError,
} from '../src/whatsapp/client.ts';
import type { WhatsAppRepository } from '../src/whatsapp/repository.ts';

const token = 'test.header.signature';
const userId = 'aa000000-0000-4000-8000-000000000052';
const conversationId = '30000000-0000-4000-8000-000000000051';
const customerId = '10000000-0000-4000-8000-000000000051';
const leadId = '50000000-0000-4000-8000-000000000051';
const followUpId = '60000000-0000-4000-8000-000000000051';
const messageId = '70000000-0000-4000-8000-000000000051';
const conversations = {
  list: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  get: vi.fn().mockResolvedValue({ id: conversationId, version: 1 }),
  messages: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  customerMessages: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  change: vi.fn().mockResolvedValue({
    id: conversationId,
    version: 2,
    automation_mode: 'human',
  }),
  reserveReply: vi.fn().mockResolvedValue({
    id: messageId,
    created: true,
    phone_e164: '+12025550051',
    phone_number_id: '12345',
  }),
  uncertainReply: vi.fn().mockResolvedValue(undefined),
};
const crm = {
  leads: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  lead: vi.fn().mockResolvedValue({ id: leadId, status: 'new' }),
  leadActivities: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  createLead: vi.fn().mockResolvedValue({ id: leadId, status: 'new' }),
  changeLead: vi.fn().mockResolvedValue({
    id: leadId,
    status: 'lost',
    lost_reason: 'No interest',
  }),
  followUps: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  createFollowUp: vi
    .fn()
    .mockResolvedValue({ id: followUpId, status: 'scheduled' }),
  changeFollowUp: vi
    .fn()
    .mockResolvedValue({ id: followUpId, status: 'cancelled' }),
};
const whatsapp = { finishSend: vi.fn().mockResolvedValue(undefined) };
const client = new MockWhatsAppClient();

beforeEach(() => vi.clearAllMocks());
function app(role: 'admin' | 'agent' = 'agent') {
  return createApp({
    corsOrigins: [],
    log: vi.fn(),
    authenticateStaff: async () => ({
      userId,
      displayName: 'Fictional Staff',
      role,
    }),
    conversationRepository: conversations as unknown as ConversationRepository,
    crmRepository: crm as unknown as CrmRepository,
    whatsapp: {
      repository: whatsapp as unknown as WhatsAppRepository,
      client,
      phoneNumberId: '12345',
      mode: 'mock',
    },
  });
}
const auth = (http: request.Test) =>
  http.set('Authorization', `Bearer ${token}`);

describe('conversation APIs', () => {
  it('filters the inbox and exposes customer history', async () => {
    const result = await auth(
      request(app()).get(
        '/api/v1/conversations?status=open&unreadOnly=true&pageSize=10',
      ),
    );
    expect(result.status).toBe(200);
    expect(conversations.list).toHaveBeenCalledWith({
      page: 1,
      pageSize: 10,
      status: 'open',
      unreadOnly: true,
    });
    expect(
      (
        await auth(
          request(app()).get(`/api/v1/customers/${customerId}/messages`),
        )
      ).status,
    ).toBe(200);
  });
  it('requires an admin for assignment and a version for takeover', async () => {
    expect(
      (
        await auth(
          request(app())
            .post(`/api/v1/conversations/${conversationId}/assignment`)
            .send({ expectedVersion: 1, assigneeId: userId }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await auth(
          request(app())
            .post(`/api/v1/conversations/${conversationId}/takeover`)
            .send({ reason: 'Help needed', summary: 'Fictional summary' }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await auth(
          request(app())
            .post(`/api/v1/conversations/${conversationId}/takeover`)
            .send({
              expectedVersion: 1,
              reason: 'Help needed',
              summary: 'Fictional summary',
            }),
        )
      ).status,
    ).toBe(200);
    expect(conversations.change).toHaveBeenCalledWith(
      expect.objectContaining({
        id: conversationId,
        action: 'takeover',
        expectedVersion: 1,
      }),
    );
  });
  it('reserves and sends a manual reply once', async () => {
    const send = vi
      .spyOn(client, 'sendText')
      .mockResolvedValueOnce('mock-provider-id');
    const route = `/api/v1/conversations/${conversationId}/replies`;
    const result = await auth(
      request(app())
        .post(route)
        .set('Idempotency-Key', 'phase5-reply-1')
        .send({ body: 'Human response' }),
    );
    expect(result.status).toBe(201);
    expect(send).toHaveBeenCalledWith('12345', '12025550051', 'Human response');
    expect(whatsapp.finishSend).toHaveBeenCalledWith(
      messageId,
      'mock-provider-id',
      null,
    );
    conversations.reserveReply.mockResolvedValueOnce({
      id: messageId,
      created: false,
      phone_number_id: '12345',
    } as never);
    expect(
      (
        await auth(
          request(app())
            .post(route)
            .set('Idempotency-Key', 'phase5-reply-1')
            .send({ body: 'Human response' }),
        )
      ).body.duplicate,
    ).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('records an ambiguous provider response without resending', async () => {
    const send = vi
      .spyOn(client, 'sendText')
      .mockRejectedValueOnce(new WhatsAppApiError(503, true));
    const result = await auth(
      request(app())
        .post(`/api/v1/conversations/${conversationId}/replies`)
        .set('Idempotency-Key', 'phase5-reply-2')
        .send({ body: 'Human response' }),
    );
    expect(result.status).toBe(202);
    expect(result.body.outcome).toBe('uncertain');
    expect(conversations.uncertainReply).toHaveBeenCalledWith(messageId);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('finalizes a confirmed provider rejection without worker execution', async () => {
    const send = vi
      .spyOn(client, 'sendText')
      .mockRejectedValueOnce(new WhatsAppApiError(400, false, 131026));
    const result = await auth(
      request(app())
        .post(`/api/v1/conversations/${conversationId}/replies`)
        .set('Idempotency-Key', 'phase5-reply-rejected')
        .send({ body: 'Human response' }),
    );
    expect(result.status).toBe(502);
    expect(whatsapp.finishSend).toHaveBeenCalledWith(
      messageId,
      null,
      'PROVIDER_REJECTED_131026',
    );
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('CRM APIs', () => {
  it('creates an agent-owned lead and validates lost reasons', async () => {
    const created = await auth(
      request(app())
        .post('/api/v1/leads')
        .send({ customerId, purchaseIntent: 'high' }),
    );
    expect(created.status).toBe(201);
    expect(crm.createLead).toHaveBeenCalledWith(
      expect.objectContaining({ customerId, purchaseIntent: 'high' }),
      userId,
      userId,
    );
    expect(
      (
        await auth(
          request(app())
            .patch(`/api/v1/leads/${leadId}/status`)
            .send({ expectedVersion: 1, status: 'lost' }),
        )
      ).status,
    ).toBe(400);
    const lost = await auth(
      request(app()).patch(`/api/v1/leads/${leadId}/status`).send({
        expectedVersion: 1,
        status: 'lost',
        lostReason: 'No interest',
      }),
    );
    expect(lost.status).toBe(200);
    expect(crm.changeLead).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'status',
        value: 'lost',
        note: 'No interest',
      }),
    );
  });
  it('schedules and cancels a follow-up', async () => {
    const dueAt = new Date(Date.now() + 86_400_000).toISOString();
    const created = await auth(
      request(app())
        .post('/api/v1/follow-ups')
        .send({ customerId, leadId, reason: 'Fictional check-in', dueAt }),
    );
    expect(created.status).toBe(201);
    expect(crm.createFollowUp).toHaveBeenCalledWith(
      expect.objectContaining({ customerId, leadId, dueAt }),
      userId,
      userId,
    );
    const cancelled = await auth(
      request(app())
        .post(`/api/v1/follow-ups/${followUpId}/cancel`)
        .send({ expectedVersion: 1 }),
    );
    expect(cancelled.body.status).toBe('cancelled');
    expect(crm.changeFollowUp).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'cancel', expectedVersion: 1 }),
    );
  });
});

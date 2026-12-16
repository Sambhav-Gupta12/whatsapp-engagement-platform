import { createHmac } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import {
  GraphWhatsAppClient,
  MockWhatsAppClient,
  WhatsAppApiError,
} from '../src/whatsapp/client.ts';
import { parseWebhook } from '../src/whatsapp/events.ts';
import type { WhatsAppRepository } from '../src/whatsapp/repository.ts';

const userId = 'aa000000-0000-4000-8000-000000000001';
const customerId = '10000000-0000-4000-8000-000000000001';
const messageId = '40000000-0000-4000-8000-000000000001';
const secret = 'fictional-app-secret';
const token = 'test.header.signature';
const repository = {
  enqueue: vi.fn().mockResolvedValue(1),
  reserve: vi.fn().mockResolvedValue({
    id: messageId,
    created: true,
    phone_e164: '+12025550101',
    template_name: 'demo',
    template_language: 'en_US',
  }),
  finishSend: vi.fn().mockResolvedValue(undefined),
  syncTemplates: vi.fn().mockResolvedValue(undefined),
};
function app(
  role: 'admin' | 'agent' = 'admin',
  client = new MockWhatsAppClient(),
) {
  return createApp({
    corsOrigins: [],
    log: vi.fn(),
    authenticateStaff: async () => ({
      userId,
      displayName: 'Fictional Staff',
      role,
    }),
    whatsapp: {
      repository: repository as unknown as WhatsAppRepository,
      client,
      webhookVerifyToken: 'verify-me',
      appSecret: secret,
      phoneNumberId: '12345',
      businessAccountId: '67890',
      mode: 'mock',
    },
  });
}
const inboundPayload = {
  object: 'whatsapp_business_account',
  entry: [
    {
      changes: [
        {
          field: 'messages',
          value: {
            metadata: { phone_number_id: '12345' },
            messages: [
              {
                id: 'wamid.inbound1',
                from: '12025550101',
                timestamp: '1760000000',
                type: 'text',
                text: { body: 'Hello' },
              },
            ],
            statuses: [
              {
                id: 'wamid.outbound1',
                status: 'delivered',
                timestamp: '1760000001',
              },
            ],
          },
        },
      ],
    },
  ],
};
function signedPost(body: string, signature?: string) {
  return request(app())
    .post('/api/v1/webhooks/whatsapp')
    .set('Content-Type', 'application/json')
    .set(
      'X-Hub-Signature-256',
      signature ??
        'sha256=' + createHmac('sha256', secret).update(body).digest('hex'),
    )
    .send(body);
}

describe('WhatsApp webhook', () => {
  it('preserves a provider reply context for later customer-scoped resolution', () => {
    const payload = structuredClone(inboundPayload);
    Object.assign(payload.entry[0]!.changes[0]!.value.messages[0]!, {
      context: { id: 'wamid.referenced' },
    });
    expect(
      parseWebhook(Buffer.from(JSON.stringify(payload)))[0]
        ?.reply_to_provider_message_id,
    ).toBe('wamid.referenced');
  });
  it('echoes a valid Meta verification challenge', async () => {
    await request(app())
      .get(
        '/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=123',
      )
      .expect(200, '123');
    await request(app())
      .get(
        '/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123',
      )
      .expect(403);
  });

  it('rejects a changed signed body before persisting anything', async () => {
    repository.enqueue.mockClear();
    const original = JSON.stringify(inboundPayload);
    await signedPost(
      original + ' ',
      'sha256=' + createHmac('sha256', secret).update(original).digest('hex'),
    ).expect(403);
    expect(repository.enqueue).not.toHaveBeenCalled();
  });

  it('persists normalized inbound and delivery events before acknowledging', async () => {
    repository.enqueue.mockClear();
    await signedPost(JSON.stringify(inboundPayload)).expect(200, {
      received: true,
    });
    expect(repository.enqueue).toHaveBeenCalledWith([
      expect.objectContaining({
        key: 'in:wamid.inbound1',
        type: 'inbound',
        body: 'Hello',
      }),
      expect.objectContaining({
        key: 'status:wamid.outbound1:delivered',
        status: 'delivered',
      }),
    ]);
  });

  it('stores deterministic restriction scope in the signed inbound event', async () => {
    repository.enqueue.mockClear();
    const payload = structuredClone(inboundPayload);
    payload.entry[0]!.changes[0]!.value.messages[0]!.text.body =
      'Mujhe promotional messages mat bhejo';
    await signedPost(JSON.stringify(payload)).expect(200);
    expect(repository.enqueue).toHaveBeenCalledWith([
      expect.objectContaining({
        key: 'in:wamid.inbound1',
        restriction: 'marketing_opt_out',
      }),
      expect.any(Object),
    ]);
  });

  it('returns a retryable error if durable ingestion fails', async () => {
    repository.enqueue.mockRejectedValueOnce(new Error('database unavailable'));
    await signedPost(JSON.stringify(inboundPayload)).expect(500);
  });
});

describe('WhatsApp sending', () => {
  it('requires staff and an idempotency key', async () => {
    await request(app())
      .post('/api/v1/whatsapp/messages')
      .send({ type: 'text', customerId, body: 'Hello' })
      .expect(401);
    await request(app('agent'))
      .post('/api/v1/whatsapp/messages')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'text', customerId, body: 'Hello' })
      .expect(400);
  });

  it('rejects a client-supplied purpose before reservation', async () => {
    repository.reserve.mockClear();
    await request(app('agent'))
      .post('/api/v1/whatsapp/messages')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'purpose-override')
      .send({
        type: 'text',
        customerId,
        body: 'Hello',
        purpose: 'reactive_support',
      })
      .expect(400);
    expect(repository.reserve).not.toHaveBeenCalled();
  });

  it('reserves and records a mock text message', async () => {
    repository.reserve.mockClear();
    repository.finishSend.mockClear();
    const result = await request(app('agent'))
      .post('/api/v1/whatsapp/messages')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'fictional-123')
      .send({ type: 'text', customerId, body: 'Hello' })
      .expect(201);
    expect(result.body).toEqual({ messageId, mode: 'mock' });
    expect(repository.reserve).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId,
        mode: 'mock',
        body: 'Hello',
        sendKey: 'fictional-123',
      }),
    );
    expect(repository.finishSend).toHaveBeenCalledWith(
      messageId,
      expect.stringMatching(/^mock-/),
      null,
    );
  });

  it('does not send a duplicate reservation', async () => {
    const client = {
      sendText: vi.fn(),
      sendTemplate: vi.fn(),
      getTemplates: vi.fn(),
    };
    repository.reserve.mockResolvedValueOnce({ id: messageId, created: false });
    await request(app('agent', client))
      .post('/api/v1/whatsapp/messages')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'fictional-123')
      .send({ type: 'text', customerId, body: 'Hello' })
      .expect(200, { messageId, duplicate: true });
    expect(client.sendText).not.toHaveBeenCalled();
  });

  it('preserves an ambiguous 429 without exposing provider details', async () => {
    const client = {
      sendText: vi
        .fn()
        .mockRejectedValue(new WhatsAppApiError(429, true, 131000)),
      sendTemplate: vi.fn(),
      getTemplates: vi.fn(),
    };
    repository.reserve.mockResolvedValueOnce({
      id: messageId,
      created: true,
      phone_e164: '+12025550101',
    });
    const result = await request(app('agent', client))
      .post('/api/v1/whatsapp/messages')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'fictional-124')
      .send({ type: 'text', customerId, body: 'Hello' })
      .expect(202);
    expect(result.body.outcome).toBe('uncertain');
    expect(repository.finishSend).toHaveBeenCalledWith(
      messageId,
      null,
      'UNCERTAIN',
    );
  });
});

describe('Meta Graph client', () => {
  it('sends an approved template using the versioned messages endpoint', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ messages: [{ id: 'wamid.fictional-template' }] }),
      );
    const client = new GraphWhatsAppClient('v27.0', 'fictional-token', fetcher);
    expect(
      await client.sendTemplate('12345', '12025550101', 'demo', 'en_US', []),
    ).toBe('wamid.fictional-template');
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      'https://graph.facebook.com/v27.0/12345/messages',
    );
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({
      messaging_product: 'whatsapp',
      to: '12025550101',
      type: 'template',
      template: { name: 'demo', language: { code: 'en_US' }, components: [] },
    });
  });

  it('uses the configured API version and parses template pages', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          data: [
            {
              id: '1',
              name: 'demo',
              language: 'en_US',
              category: 'MARKETING',
              status: 'APPROVED',
              components: [],
            },
          ],
          paging: {
            next: 'https://graph.facebook.com/next',
            cursors: { after: 'next' },
          },
        }),
      )
      .mockResolvedValueOnce(Response.json({ data: [] }));
    const client = new GraphWhatsAppClient('v27.0', 'fictional-token', fetcher);
    expect((await client.getTemplates('67890')).map((x) => x.name)).toEqual([
      'demo',
    ]);
    expect(fetcher.mock.calls[0]?.[0]).toContain(
      '/v27.0/67890/message_templates',
    );
    expect(fetcher.mock.calls[1]?.[0]).toContain('after=next');
    expect(
      new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('Authorization'),
    ).toBe('Bearer fictional-token');
  });

  it('classifies throttling without returning provider error text', async () => {
    const client = new GraphWhatsAppClient(
      'v27.0',
      'fictional-token',
      vi.fn<typeof fetch>().mockResolvedValue(
        Response.json(
          {
            error: { code: 131000, message: 'Private provider detail' },
          },
          { status: 429 },
        ),
      ),
    );
    await expect(
      client.sendText('12345', '12025550101', 'Hello'),
    ).rejects.toMatchObject({
      status: 429,
      retryable: true,
      providerCode: 131000,
    });
  });
});

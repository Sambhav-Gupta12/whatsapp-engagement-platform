import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import { dispatchCampaignJob } from '../src/campaigns/dispatch.ts';
import type { CampaignRepository } from '../src/campaigns/repository.ts';
import {
  GraphWhatsAppClient,
  WhatsAppApiError,
} from '../src/whatsapp/client.ts';

const campaignId = '30000000-0000-4000-8000-000000000001';
const segmentId = '20000000-0000-4000-8000-000000000001';
const templateId = '40000000-0000-4000-8000-000000000001';
const token = 'test.header.signature';
const job = {
  job_id: '50000000-0000-4000-8000-000000000001',
  lease_token: '60000000-0000-4000-8000-000000000001',
  recipient_id: '70000000-0000-4000-8000-000000000001',
};
const prepared = {
  action: 'send' as const,
  message_id: '80000000-0000-4000-8000-000000000001',
  phone_e164: '+12025550101',
  phone_number_id: '12345',
  template_name: 'demo',
  template_language: 'en_US',
  components: [],
};
const repository = {
  save: vi.fn().mockResolvedValue(campaignId),
  list: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  get: vi.fn().mockResolvedValue({ id: campaignId, status: 'draft' }),
  preview: vi.fn().mockResolvedValue({
    segmentCount: 500,
    eligibleNow: 475,
    dailyLimit: 1000,
  }),
  recipients: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  schedule: vi.fn().mockResolvedValue(500),
  changeStatus: vi.fn().mockResolvedValue('paused'),
  claim: vi.fn().mockResolvedValue(job),
  prepare: vi.fn().mockResolvedValue(prepared),
  finish: vi.fn().mockResolvedValue(undefined),
  fail: vi.fn().mockResolvedValue(undefined),
};

beforeEach(() => vi.clearAllMocks());

function app(role: 'admin' | 'agent') {
  return createApp({
    corsOrigins: [],
    log: vi.fn(),
    authenticateStaff: async () => ({
      userId: 'aa000000-0000-4000-8000-000000000001',
      displayName: 'Fictional Staff',
      role,
    }),
    campaigns: {
      repository: repository as unknown as CampaignRepository,
      phoneNumberId: '12345',
      businessAccountId: '67890',
      mode: 'mock',
      dailyLimit: 1000,
      cooldownHours: 24,
    },
  });
}

describe('campaign management', () => {
  it('requires admin access', async () => {
    expect(
      (
        await request(app('agent'))
          .get('/api/v1/campaigns')
          .set('Authorization', `Bearer ${token}`)
      ).status,
    ).toBe(403);
  });
  it('validates and saves a draft with template mappings', async () => {
    const input = {
      name: 'Fictional winter offer',
      segmentId,
      templateId,
      parameterMap: { '1': 'display_name' },
    };
    expect(
      (
        await request(app('admin'))
          .post('/api/v1/campaigns')
          .set('Authorization', `Bearer ${token}`)
          .send(input)
      ).status,
    ).toBe(201);
    expect(repository.save).toHaveBeenCalledWith(input, expect.any(String));
    expect(
      (
        await request(app('admin'))
          .post('/api/v1/campaigns')
          .set('Authorization', `Bearer ${token}`)
          .send({ ...input, parameterMap: { '1': 'secret' } })
      ).status,
    ).toBe(400);
  });
  it('previews and schedules a synthetic 500-recipient campaign', async () => {
    const preview = await request(app('admin'))
      .get(`/api/v1/campaigns/${campaignId}/preview`)
      .set('Authorization', `Bearer ${token}`);
    expect(preview.body).toMatchObject({ segmentCount: 500, eligibleNow: 475 });
    expect(repository.preview).toHaveBeenCalledWith(
      campaignId,
      'mock',
      1000,
      24,
    );
    const scheduledAt = new Date(Date.now() + 60_000).toISOString();
    const scheduled = await request(app('admin'))
      .post(`/api/v1/campaigns/${campaignId}/schedule`)
      .set('Authorization', `Bearer ${token}`)
      .send({ scheduledAt });
    expect(scheduled.body.recipientCount).toBe(500);
    expect(repository.schedule).toHaveBeenCalledWith(
      campaignId,
      scheduledAt,
      '12345',
      '67890',
      'mock',
    );
  });
});

describe('campaign dispatch', () => {
  const client = new GraphWhatsAppClient(
    'v27.0',
    'fictional-token',
    vi.fn() as unknown as typeof fetch,
  );
  it('records accepted Meta responses once', async () => {
    const send = vi
      .spyOn(client, 'sendTemplate')
      .mockResolvedValueOnce('wamid-fictional');
    await dispatchCampaignJob(
      repository as unknown as CampaignRepository,
      client,
      1000,
      24,
    );
    expect(send).toHaveBeenCalledTimes(1);
    expect(repository.finish).toHaveBeenCalledWith(
      job,
      prepared.message_id,
      'wamid-fictional',
      null,
    );
  });
  it('records ambiguous API failures without retrying the send', async () => {
    const send = vi
      .spyOn(client, 'sendTemplate')
      .mockRejectedValueOnce(new WhatsAppApiError(503, true));
    await dispatchCampaignJob(
      repository as unknown as CampaignRepository,
      client,
      1000,
      24,
    );
    expect(send).toHaveBeenCalledTimes(1);
    expect(repository.finish).toHaveBeenCalledWith(
      job,
      prepared.message_id,
      null,
      'UNCERTAIN',
    );
    expect(repository.fail).not.toHaveBeenCalled();
  });
  it('never calls Meta when the SQL policy gate skips a recipient', async () => {
    repository.prepare.mockResolvedValueOnce({
      action: 'skipped',
      reason: 'CONSENT_REQUIRED',
    } as never);
    const send = vi.spyOn(client, 'sendTemplate');
    await dispatchCampaignJob(
      repository as unknown as CampaignRepository,
      client,
      1000,
      24,
    );
    expect(send).not.toHaveBeenCalled();
  });
});

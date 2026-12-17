import { describe, expect, it, vi } from 'vitest';
import { readEnvironment } from '../src/config/env.ts';
import { GraphWhatsAppClient } from '../src/whatsapp/client.ts';
import { dispatchCampaignJob } from '../src/campaigns/dispatch.ts';
import { dispatchFollowUpJob } from '../src/engagement/dispatch.ts';
import { dispatchAutonomousReplyJob } from '../src/engagement/auto-reply.ts';

describe('restricted live dispatch', () => {
  it('rejects empty and invalid restricted allowlists', () => {
    expect(() => readEnvironment({ WHATSAPP_LIVE_TEST_MODE: 'true' })).toThrow(
      'WHATSAPP_LIVE_TEST_RECIPIENTS',
    );
    expect(() =>
      readEnvironment({
        WHATSAPP_LIVE_TEST_MODE: 'true',
        WHATSAPP_LIVE_TEST_RECIPIENTS: '123',
      }),
    ).toThrow('WHATSAPP_LIVE_TEST_RECIPIENTS');
  });

  it('allows configured recipients and blocks others before transport', async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(JSON.stringify({ messages: [{ id: 'accepted' }] }), {
          status: 200,
        }),
    );
    const client = new GraphWhatsAppClient(
      'v27.0',
      'fictional-token',
      fetcher as typeof fetch,
      ['+919876543210'],
    );
    await expect(client.sendText('123', '919876543210', 'hello')).resolves.toBe(
      'accepted',
    );
    await expect(
      client.sendTemplate('123', '919876543211', 'test', 'en', []),
    ).rejects.toMatchObject({ code: 'RECIPIENT_NOT_ALLOWLISTED' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['mock', 'live'],
    ['live', 'mock'],
  ] as const)(
    'blocks %s reservations through %s provider',
    async (reserved, provider) => {
      const sendTemplate = vi.fn();
      const finish = vi.fn();
      const repository = {
        claim: vi.fn(async () => ({
          job_id: 'job',
          lease_token: 'lease',
          recipient_id: 'recipient',
        })),
        prepare: vi.fn(async () => ({
          action: 'send' as const,
          message_id: 'message',
          phone_e164: '+919876543210',
          phone_number_id: '123',
          template_name: 'test',
          template_language: 'en',
          components: [],
        })),
        finish,
        fail: vi.fn(),
      };
      await dispatchCampaignJob(
        repository as never,
        { sendTemplate } as never,
        1000,
        24,
        provider,
        async () => reserved,
      );
      expect(sendTemplate).not.toHaveBeenCalled();
      expect(finish).toHaveBeenCalledWith(
        expect.anything(),
        'message',
        null,
        'DISPATCH_MODE_MISMATCH',
      );
    },
  );
  it('blocks incompatible automated reservations', async () => {
    const job = { job_id: 'job', lease_token: 'lease' };
    const sendTemplate = vi.fn();
    const sendText = vi.fn();
    const followFinish = vi.fn();
    const replyFinish = vi.fn();
    await dispatchFollowUpJob(
      {
        claim: async () => job,
        prepare: async () => ({
          action: 'send',
          message_id: 'message',
          phone_e164: '+919876543210',
          phone_number_id: '123',
          template_name: 'test',
          template_language: 'en',
          components: [],
        }),
        finish: followFinish,
        fail: vi.fn(),
      } as never,
      { sendTemplate } as never,
      1000,
      24,
      3,
      'live',
      async () => 'mock',
    );
    await dispatchAutonomousReplyJob(
      {
        claim: async () => job,
        prepare: async () => ({
          action: 'send',
          message_id: 'message',
          phone_e164: '+919876543210',
          phone_number_id: '123',
          body: 'reply',
        }),
        finish: replyFinish,
      } as never,
      { sendText } as never,
      true,
      'live',
      async () => 'mock',
    );
    expect(sendTemplate).not.toHaveBeenCalled();
    expect(sendText).not.toHaveBeenCalled();
    expect(followFinish).toHaveBeenCalledWith(
      job,
      'message',
      null,
      'DISPATCH_MODE_MISMATCH',
    );
    expect(replyFinish).toHaveBeenCalledWith(
      job,
      'message',
      null,
      'DISPATCH_MODE_MISMATCH',
    );
  });

  it.each(['campaign', 'follow-up', 'autonomous'] as const)(
    'blocks old-account %s reservations before provider transport',
    async (path) => {
      const job = {
        job_id: 'job',
        lease_token: 'lease',
        recipient_id: 'recipient',
      };
      const sendTemplate = vi.fn(async () => 'accepted');
      const sendText = vi.fn(async () => 'accepted');
      const finish = vi.fn();
      const prepared = {
        action: 'send',
        message_id: 'message',
        phone_e164: '+919876543210',
        phone_number_id: 'old-phone',
        template_name: 'offer',
        template_language: 'en',
        components: [],
        body: 'reply',
      };
      const queue = {
        claim: async () => job,
        prepare: async () => prepared,
        finish,
        fail: vi.fn(),
      };
      const identity = async () => ({
        phoneNumberId: 'old-phone',
        businessAccountId: 'old-account',
      });
      if (path === 'campaign')
        await dispatchCampaignJob(
          queue as never,
          { sendTemplate } as never,
          1000,
          24,
          'live',
          async () => 'live',
          'new-phone',
          'new-account',
          identity,
        );
      if (path === 'follow-up')
        await dispatchFollowUpJob(
          queue as never,
          { sendTemplate } as never,
          1000,
          24,
          3,
          'live',
          async () => 'live',
          'new-phone',
          'new-account',
          identity,
        );
      if (path === 'autonomous')
        await dispatchAutonomousReplyJob(
          queue as never,
          { sendText } as never,
          true,
          'live',
          async () => 'live',
          5,
          30,
          'new-phone',
          identity,
        );
      expect(sendTemplate).not.toHaveBeenCalled();
      expect(sendText).not.toHaveBeenCalled();
      expect(finish).toHaveBeenCalledWith(
        job,
        'message',
        null,
        'DISPATCH_ACCOUNT_MISMATCH',
      );
    },
  );

  it('dispatches a compatible campaign reservation', async () => {
    const job = {
      job_id: 'job',
      lease_token: 'lease',
      recipient_id: 'recipient',
    };
    const sendTemplate = vi.fn(async () => 'accepted');
    const finish = vi.fn();
    await dispatchCampaignJob(
      {
        claim: async () => job,
        prepare: async () => ({
          action: 'send',
          message_id: 'message',
          phone_e164: '+919876543210',
          phone_number_id: 'new-phone',
          template_name: 'offer',
          template_language: 'en',
          components: [],
        }),
        finish,
        fail: vi.fn(),
      } as never,
      { sendTemplate } as never,
      1000,
      24,
      'live',
      async () => 'live',
      'new-phone',
      'new-account',
      async () => ({
        phoneNumberId: 'new-phone',
        businessAccountId: 'new-account',
      }),
    );
    expect(sendTemplate).toHaveBeenCalledOnce();
    expect(finish).toHaveBeenCalledWith(job, 'message', 'accepted', null);
  });

  it('blocks a campaign when only its business account is stale', async () => {
    const job = {
      job_id: 'job',
      lease_token: 'lease',
      recipient_id: 'recipient',
    };
    const sendTemplate = vi.fn();
    const finish = vi.fn();
    await dispatchCampaignJob(
      {
        claim: async () => job,
        prepare: async () => ({
          action: 'send',
          message_id: 'message',
          phone_e164: '+919876543210',
          phone_number_id: 'current-phone',
          template_name: 'offer',
          template_language: 'en',
          components: [],
        }),
        finish,
        fail: vi.fn(),
      } as never,
      { sendTemplate } as never,
      1000,
      24,
      'live',
      async () => 'live',
      'current-phone',
      'current-account',
      async () => ({
        phoneNumberId: 'current-phone',
        businessAccountId: 'old-account',
      }),
    );
    expect(sendTemplate).not.toHaveBeenCalled();
    expect(finish).toHaveBeenCalledWith(
      job,
      'message',
      null,
      'DISPATCH_ACCOUNT_MISMATCH',
    );
  });
});

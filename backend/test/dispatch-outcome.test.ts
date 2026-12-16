import { describe, expect, it, vi } from 'vitest';
import {
  WhatsAppApiError,
  type WhatsAppClient,
} from '../src/whatsapp/client.ts';
import { sendFailureCode } from '../src/whatsapp/outcome.ts';
import {
  dispatchAutonomousReplyJob,
  type AutonomousReplyQueue,
} from '../src/engagement/auto-reply.ts';

describe('outbound outcome evidence', () => {
  it.each([
    [new WhatsAppApiError(400, false, 131047), 'PROVIDER_REJECTED_131047'],
    [new WhatsAppApiError(400, false), 'UNCERTAIN'],
    [new WhatsAppApiError(429, true, 131000), 'UNCERTAIN'],
    [new WhatsAppApiError(503, true), 'UNCERTAIN'],
    [new Error('connection reset'), 'UNCERTAIN'],
  ])('classifies %s conservatively', (error, expected) => {
    expect(sendFailureCode(error)).toBe(expected);
  });

  it('never invokes the provider when an autonomous reservation was recovered', async () => {
    const queue = {
      claim: vi.fn().mockResolvedValue({ job_id: 'job', lease_token: 'lease' }),
      prepare: vi.fn().mockResolvedValue({ action: 'already_reserved' }),
      finish: vi.fn(),
    };
    const client = { sendText: vi.fn() };
    expect(
      await dispatchAutonomousReplyJob(
        queue as unknown as AutonomousReplyQueue,
        client as unknown as WhatsAppClient,
        true,
      ),
    ).toBe(true);
    expect(client.sendText).not.toHaveBeenCalled();
    expect(queue.finish).not.toHaveBeenCalled();
  });

  it('records an ambiguous autonomous provider result once', async () => {
    const job = { job_id: 'job', lease_token: 'lease' };
    const queue = {
      claim: vi.fn().mockResolvedValue(job),
      prepare: vi.fn().mockResolvedValue({
        action: 'send',
        message_id: 'message',
        phone_number_id: 'phone',
        phone_e164: '+15550000991',
        body: 'Automated assistant: Hello',
      }),
      finish: vi.fn(),
    };
    const client = {
      sendText: vi.fn().mockRejectedValue(new WhatsAppApiError(503, true)),
    };
    await dispatchAutonomousReplyJob(
      queue as unknown as AutonomousReplyQueue,
      client as unknown as WhatsAppClient,
      true,
    );
    expect(client.sendText).toHaveBeenCalledOnce();
    expect(queue.finish).toHaveBeenCalledWith(
      job,
      'message',
      null,
      'UNCERTAIN',
    );
  });
});

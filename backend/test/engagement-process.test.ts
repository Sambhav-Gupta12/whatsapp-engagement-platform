import { describe, expect, it, vi } from 'vitest';
import { HttpError } from '../src/shared/errors.ts';
import { dispatchEngagementProcessJob } from '../src/engagement/process-dispatch.ts';
import type { EngagementProcessQueue } from '../src/engagement/process-queue.ts';
import type { EngagementService } from '../src/engagement/service.ts';

const job = {
  job_id: '11111111-1111-4111-8111-111111111111',
  lease_token: '22222222-2222-4222-8222-222222222222',
  conversation_id: '33333333-3333-4333-8333-333333333333',
  customer_id: '44444444-4444-4444-8444-444444444444',
  source_message_id: '55555555-5555-4555-8555-555555555555',
};

function harness() {
  const queue = {
    claim: vi.fn().mockResolvedValue(job),
    prepare: vi.fn().mockResolvedValue('process'),
    renew: vi.fn().mockResolvedValue(undefined),
    complete: vi.fn().mockResolvedValue(undefined),
    fail: vi.fn().mockResolvedValue(undefined),
  };
  const service = { process: vi.fn().mockResolvedValue({ action: 'none' }) };
  return { queue, service };
}

async function run(h: ReturnType<typeof harness>) {
  return dispatchEngagementProcessJob(
    h.queue as unknown as EngagementProcessQueue,
    h.service as unknown as EngagementService,
  );
}

describe('automatic engagement dispatch', () => {
  it('processes the source-bound job once without sending a message', async () => {
    const h = harness();
    expect(await run(h)).toBe(true);
    expect(h.service.process).toHaveBeenCalledWith(job.conversation_id, {
      jobId: job.job_id,
      leaseToken: job.lease_token,
      sourceMessageId: job.source_message_id,
      signal: expect.any(AbortSignal),
    });
    expect(h.queue.complete).toHaveBeenCalledWith(job);
    expect(h.queue.fail).not.toHaveBeenCalled();
  });

  it('skips superseded jobs before AI work', async () => {
    const h = harness();
    h.queue.prepare.mockResolvedValue('superseded');
    await run(h);
    expect(h.service.process).not.toHaveBeenCalled();
    expect(h.queue.complete).not.toHaveBeenCalled();
  });

  it('recognizes a manual decision winning during AI work', async () => {
    const h = harness();
    h.service.process.mockRejectedValue(
      new HttpError(409, 'STATE_CONFLICT', 'changed'),
    );
    h.queue.prepare
      .mockResolvedValueOnce('process')
      .mockResolvedValueOnce('already_decided');
    await run(h);
    expect(h.queue.prepare).toHaveBeenCalledTimes(2);
    expect(h.queue.fail).not.toHaveBeenCalled();
  });

  it('retries transient failures and marks invalid context permanent', async () => {
    const h = harness();
    h.service.process.mockRejectedValueOnce(new Error('database down'));
    await run(h);
    expect(h.queue.fail).toHaveBeenCalledWith(job, 'PROCESSING_FAILED', false);
    h.service.process.mockRejectedValueOnce(
      new HttpError(503, 'DATA_INVALID', 'invalid'),
    );
    await run(h);
    expect(h.queue.fail).toHaveBeenCalledWith(job, 'INVALID_CONTEXT', true);
  });

  it('leaves an applied decision for lease recovery if completion fails', async () => {
    const h = harness();
    h.queue.complete.mockRejectedValue(new Error('database down'));
    await run(h);
    expect(h.queue.fail).toHaveBeenCalledWith(job, 'PROCESSING_FAILED', false);
  });
});

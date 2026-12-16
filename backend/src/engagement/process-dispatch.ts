import type { EngagementService } from './service.ts';
import type {
  EngagementProcessJob,
  EngagementProcessQueue,
} from './process-queue.ts';
import { HttpError } from '../shared/errors.ts';

type Queue = Pick<
  EngagementProcessQueue,
  'claim' | 'prepare' | 'renew' | 'complete' | 'fail'
>;
type Processor = Pick<EngagementService, 'process'>;

export async function dispatchEngagementProcessJob(
  queue: Queue,
  service: Processor,
): Promise<boolean> {
  const job = await queue.claim();
  if (!job) return false;
  await processClaimedJob(queue, service, job);
  return true;
}

export async function processClaimedJob(
  queue: Queue,
  service: Processor,
  job: EngagementProcessJob,
): Promise<void> {
  const state = await queue.prepare(job);
  if (state !== 'process') return;
  let leaseLost = false;
  const leaseController = new AbortController();
  const heartbeat = setInterval(() => {
    void queue.renew(job).catch(() => {
      leaseLost = true;
      leaseController.abort();
    });
  }, 30_000);
  heartbeat.unref();
  try {
    await service.process(job.conversation_id, {
      jobId: job.job_id,
      leaseToken: job.lease_token,
      sourceMessageId: job.source_message_id,
      signal: leaseController.signal,
    });
    if (!leaseLost) await queue.complete(job);
  } catch (error) {
    if (leaseLost) return;
    if (
      error instanceof HttpError &&
      ['STALE_MESSAGE', 'STATE_CONFLICT', 'LEASE_LOST', 'NOT_FOUND'].includes(
        error.code,
      )
    ) {
      // A newer inbound or a manual decision can win during AI work.
      if (error.code !== 'LEASE_LOST') {
        const current = await queue.prepare(job);
        if (current === 'process')
          await queue.fail(job, 'STATE_CHANGED', false);
      }
      return;
    }
    const permanent =
      error instanceof HttpError &&
      ['NO_CONTEXT', 'DATA_INVALID'].includes(error.code);
    await queue.fail(
      job,
      permanent ? 'INVALID_CONTEXT' : 'PROCESSING_FAILED',
      permanent,
    );
  } finally {
    clearInterval(heartbeat);
  }
}

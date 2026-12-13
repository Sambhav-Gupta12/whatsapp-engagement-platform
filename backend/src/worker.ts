import { setTimeout as delay } from 'node:timers/promises';
import { readEnvironment } from './config/env.ts';
import { createLogger } from './shared/logger.ts';
import { createWhatsAppRepository } from './whatsapp/repository.ts';

const env = readEnvironment(process.env);
const log = createLogger(env.LOG_LEVEL);
if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
  throw new Error(
    'WhatsApp worker requires SUPABASE_URL and SUPABASE_SECRET_KEY',
  );
}
const repository = createWhatsAppRepository(
  env.SUPABASE_URL,
  env.SUPABASE_SECRET_KEY,
);
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    stopping = true;
  });
}

while (!stopping) {
  try {
    const job = await repository.claim();
    if (!job) {
      await delay(1000);
      continue;
    }
    try {
      await repository.completeJob(job.job_id, job.lease_token);
      log('info', 'whatsapp.webhook.processed', { eventId: job.event_id });
    } catch {
      await repository.failJob(
        job.job_id,
        job.lease_token,
        'PROCESSING_FAILED',
      );
      log('warn', 'whatsapp.webhook.retry', { eventId: job.event_id });
    }
  } catch {
    log('error', 'whatsapp.worker.unavailable');
    await delay(5000);
  }
}

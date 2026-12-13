import { setTimeout as delay } from 'node:timers/promises';
import { readEnvironment } from './config/env.ts';
import { createLogger } from './shared/logger.ts';
import { createWhatsAppRepository } from './whatsapp/repository.ts';
import { createCampaignRepository } from './campaigns/repository.ts';
import { dispatchCampaignJob } from './campaigns/dispatch.ts';
import { createFollowUpQueue } from './engagement/queue.ts';
import { dispatchFollowUpJob } from './engagement/dispatch.ts';
import { GraphWhatsAppClient, MockWhatsAppClient } from './whatsapp/client.ts';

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
const campaigns = createCampaignRepository(
  env.SUPABASE_URL,
  env.SUPABASE_SECRET_KEY,
);
const followUps = createFollowUpQueue(
  env.SUPABASE_URL,
  env.SUPABASE_SECRET_KEY,
);
const client =
  env.WHATSAPP_MODE === 'live'
    ? new GraphWhatsAppClient(
        env.WHATSAPP_GRAPH_VERSION,
        env.WHATSAPP_ACCESS_TOKEN!,
      )
    : new MockWhatsAppClient();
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
      if (
        await dispatchCampaignJob(
          campaigns,
          client,
          env.CAMPAIGN_DAILY_SEND_LIMIT,
          env.CAMPAIGN_CUSTOMER_COOLDOWN_HOURS,
        )
      )
        continue;
      if (
        (env.WHATSAPP_MODE === 'mock' ||
          env.ENGAGEMENT_LIVE_SEND_ENABLED === 'true') &&
        (await dispatchFollowUpJob(
          followUps,
          client,
          env.CAMPAIGN_DAILY_SEND_LIMIT,
          env.CAMPAIGN_CUSTOMER_COOLDOWN_HOURS,
          env.ENGAGEMENT_CUSTOMER_DAILY_CAP,
        ))
      )
        continue;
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

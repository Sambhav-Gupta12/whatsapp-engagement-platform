import { setTimeout as delay } from 'node:timers/promises';
import { readEnvironment } from './config/env.ts';
import { createLogger } from './shared/logger.ts';
import { pollFair } from './shared/fair-poller.ts';
import { createWhatsAppRepository } from './whatsapp/repository.ts';
import { createCampaignRepository } from './campaigns/repository.ts';
import { dispatchCampaignJob } from './campaigns/dispatch.ts';
import { createFollowUpQueue } from './engagement/queue.ts';
import { dispatchFollowUpJob } from './engagement/dispatch.ts';
import { createEngagementProcessQueue } from './engagement/process-queue.ts';
import { dispatchEngagementProcessJob } from './engagement/process-dispatch.ts';
import {
  createAutonomousReplyQueue,
  dispatchAutonomousReplyJob,
} from './engagement/auto-reply.ts';
import { createEngagementRepository } from './engagement/repository.ts';
import { EngagementService } from './engagement/service.ts';
import { createAiContextRepository } from './ai/context.ts';
import { createKnowledgeRepository } from './knowledge/repository.ts';
import { AiService } from './ai/service.ts';
import { GeminiJsonClient } from './ai/client.ts';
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
const engagementQueue = createEngagementProcessQueue(
  env.SUPABASE_URL,
  env.SUPABASE_SECRET_KEY,
);
const autonomousReplies = createAutonomousReplyQueue(
  env.SUPABASE_URL,
  env.SUPABASE_SECRET_KEY,
);
const engagementService =
  env.GEMINI_API_KEY && env.GEMINI_MODEL
    ? new EngagementService(
        createEngagementRepository(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, log),
        new AiService(
          new GeminiJsonClient(
            env.GEMINI_MODEL,
            env.GEMINI_API_KEY,
            env.GEMINI_TIMEOUT_MS,
          ),
          createAiContextRepository(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY),
          createKnowledgeRepository(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY),
        ),
        {
          mode: env.WHATSAPP_MODE,
          followUpTemplateId: env.ENGAGEMENT_FOLLOW_UP_TEMPLATE_ID,
          cooldownHours: env.CAMPAIGN_CUSTOMER_COOLDOWN_HOURS,
          dailyLimit: env.ENGAGEMENT_CUSTOMER_DAILY_CAP,
          liveEnabled: env.ENGAGEMENT_LIVE_SEND_ENABLED === 'true',
          businessAccountId: env.WHATSAPP_BUSINESS_ACCOUNT_ID,
          autoReplyEnabled: env.ENGAGEMENT_AUTO_REPLY_ENABLED === 'true',
          pipelineTimeoutMs: env.ENGAGEMENT_AI_PIPELINE_TIMEOUT_MS,
        },
      )
    : undefined;
const client =
  env.WHATSAPP_MODE === 'live'
    ? new GraphWhatsAppClient(
        env.WHATSAPP_GRAPH_VERSION,
        env.WHATSAPP_ACCESS_TOKEN!,
        fetch,
        env.WHATSAPP_LIVE_TEST_MODE === 'true'
          ? env.WHATSAPP_LIVE_TEST_RECIPIENTS
          : null,
      )
    : new MockWhatsAppClient();
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    stopping = true;
  });
}

let pollOffset = 0;
while (!stopping) {
  try {
    try {
      await repository.sweepStaleReservations();
    } catch {
      log('warn', 'whatsapp.reservation_sweep.unavailable');
    }
    const polls = [
      async () => {
        const job = await repository.claim();
        if (!job) return false;
        try {
          await repository.completeJob(
            job.job_id,
            job.lease_token,
            env.ENGAGEMENT_AUTO_PROCESS_ENABLED === 'true',
          );
          log('info', 'whatsapp.webhook.processed', { eventId: job.event_id });
        } catch {
          await repository.failJob(
            job.job_id,
            job.lease_token,
            'PROCESSING_FAILED',
          );
          log('warn', 'whatsapp.webhook.retry', { eventId: job.event_id });
        }
        return true;
      },
      async () => {
        if (!engagementService) return false;
        const handled = await dispatchEngagementProcessJob(
          engagementQueue,
          engagementService,
        );
        if (handled) log('info', 'engagement.job.handled');
        return handled;
      },
      async () =>
        env.WHATSAPP_MODE === 'mock' ||
        env.ENGAGEMENT_LIVE_SEND_ENABLED === 'true'
          ? dispatchAutonomousReplyJob(
              autonomousReplies,
              client,
              env.ENGAGEMENT_AUTO_REPLY_ENABLED === 'true',
              env.WHATSAPP_MODE,
              (id) => repository.reservedMode(id),
              env.ENGAGEMENT_REACTIVE_MINUTE_CAP,
              env.ENGAGEMENT_REACTIVE_HOUR_CAP,
              env.WHATSAPP_PHONE_NUMBER_ID,
              (id) => repository.reservedIdentity(id),
            )
          : false,
      async () => {
        if (!env.WHATSAPP_PHONE_NUMBER_ID) return false;
        const result = await campaigns.generateDue(
          env.WHATSAPP_MODE,
          env.WHATSAPP_PHONE_NUMBER_ID,
          env.WHATSAPP_BUSINESS_ACCOUNT_ID,
        );
        return result !== null;
      },
      async () =>
        dispatchCampaignJob(
          campaigns,
          client,
          env.CAMPAIGN_DAILY_SEND_LIMIT,
          env.CAMPAIGN_CUSTOMER_COOLDOWN_HOURS,
          env.WHATSAPP_MODE,
          (id) => repository.reservedMode(id),
          env.WHATSAPP_PHONE_NUMBER_ID,
          env.WHATSAPP_BUSINESS_ACCOUNT_ID,
          (id) => repository.reservedIdentity(id),
        ),
      async () =>
        env.WHATSAPP_MODE === 'mock' ||
        env.ENGAGEMENT_LIVE_SEND_ENABLED === 'true'
          ? dispatchFollowUpJob(
              followUps,
              client,
              env.CAMPAIGN_DAILY_SEND_LIMIT,
              env.CAMPAIGN_CUSTOMER_COOLDOWN_HOURS,
              env.ENGAGEMENT_CUSTOMER_DAILY_CAP,
              env.WHATSAPP_MODE,
              (id) => repository.reservedMode(id),
              env.WHATSAPP_PHONE_NUMBER_ID,
              env.WHATSAPP_BUSINESS_ACCOUNT_ID,
              (id) => repository.reservedIdentity(id),
            )
          : false,
    ];
    const result = await pollFair(polls, pollOffset, () =>
      log('error', 'whatsapp.worker.poll_failed'),
    );
    pollOffset = result.nextOffset;
    if (!result.handled) await delay(1000);
  } catch {
    log('error', 'whatsapp.worker.unavailable');
    await delay(5000);
  }
}

import { createServer } from 'node:http';
import { createApp } from './app.ts';
import { createAnalyticsRepository } from './analytics/repository.ts';
import { GeminiJsonClient } from './ai/client.ts';
import { createAiContextRepository } from './ai/context.ts';
import { AiService } from './ai/service.ts';
import { createEngagementRepository } from './engagement/repository.ts';
import { EngagementService } from './engagement/service.ts';
import { createKnowledgeRepository } from './knowledge/repository.ts';
import { createSupabaseStaffAuthenticator } from './auth/supabase.ts';
import { readEnvironment } from './config/env.ts';
import { createCustomerRepository } from './customers/repository.ts';
import { createConversationRepository } from './conversations/repository.ts';
import { createCrmRepository } from './crm/repository.ts';
import { createCampaignRepository } from './campaigns/repository.ts';
import { createLogger } from './shared/logger.ts';
import { GraphWhatsAppClient, MockWhatsAppClient } from './whatsapp/client.ts';
import { createWhatsAppRepository } from './whatsapp/repository.ts';

const env = readEnvironment(process.env);
const log = createLogger(env.LOG_LEVEL);
const authenticateStaff =
  env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY
    ? createSupabaseStaffAuthenticator({
        url: env.SUPABASE_URL,
        publishableKey: env.SUPABASE_PUBLISHABLE_KEY,
      })
    : undefined;
const customerRepository =
  env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
    ? createCustomerRepository(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY)
    : undefined;
const whatsappRepository =
  env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
    ? createWhatsAppRepository(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY)
    : undefined;
const campaignRepository =
  env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
    ? createCampaignRepository(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY)
    : undefined;
const conversationRepository =
  env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
    ? createConversationRepository(
        env.SUPABASE_URL,
        env.SUPABASE_SECRET_KEY,
        log,
      )
    : undefined;
const crmRepository =
  env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
    ? createCrmRepository(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY)
    : undefined;
const knowledgeRepository =
  env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
    ? createKnowledgeRepository(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY)
    : undefined;
const aiContextRepository =
  env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
    ? createAiContextRepository(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY)
    : undefined;
const aiService =
  env.GEMINI_API_KEY &&
  env.GEMINI_MODEL &&
  aiContextRepository &&
  knowledgeRepository
    ? new AiService(
        new GeminiJsonClient(
          env.GEMINI_MODEL,
          env.GEMINI_API_KEY,
          env.GEMINI_TIMEOUT_MS,
        ),
        aiContextRepository,
        knowledgeRepository,
      )
    : undefined;
const engagementRepository =
  env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
    ? createEngagementRepository(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, log)
    : undefined;
const engagementService =
  engagementRepository && aiService
    ? new EngagementService(engagementRepository, aiService, {
        mode: env.WHATSAPP_MODE,
        followUpTemplateId: env.ENGAGEMENT_FOLLOW_UP_TEMPLATE_ID,
        cooldownHours: env.CAMPAIGN_CUSTOMER_COOLDOWN_HOURS,
        dailyLimit: env.ENGAGEMENT_CUSTOMER_DAILY_CAP,
        liveEnabled: env.ENGAGEMENT_LIVE_SEND_ENABLED === 'true',
        businessAccountId: env.WHATSAPP_BUSINESS_ACCOUNT_ID,
        pipelineTimeoutMs: env.ENGAGEMENT_AI_PIPELINE_TIMEOUT_MS,
      })
    : undefined;
const whatsappClient =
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
const server = createServer(
  createApp({
    analyticsRepository:
      env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
        ? createAnalyticsRepository(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY)
        : undefined,
    corsOrigins: env.CORS_ORIGINS,
    log,
    authenticateStaff,
    messagingMode:
      env.WHATSAPP_MODE === 'mock'
        ? 'mock_demo'
        : env.WHATSAPP_LIVE_TEST_MODE === 'true'
          ? 'restricted_live_test'
          : 'production_live',
    customerRepository,
    conversationRepository,
    crmRepository,
    knowledgeRepository,
    aiService,
    engagementRepository,
    engagementService,
    campaigns: {
      repository: campaignRepository,
      phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
      businessAccountId: env.WHATSAPP_BUSINESS_ACCOUNT_ID,
      mode: env.WHATSAPP_MODE,
      dailyLimit: env.CAMPAIGN_DAILY_SEND_LIMIT,
      cooldownHours: env.CAMPAIGN_CUSTOMER_COOLDOWN_HOURS,
    },
    whatsapp: {
      repository: whatsappRepository,
      client: whatsappClient,
      phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
      businessAccountId: env.WHATSAPP_BUSINESS_ACCOUNT_ID,
      webhookVerifyToken: env.META_WEBHOOK_VERIFY_TOKEN,
      appSecret: env.META_APP_SECRET,
      mode: env.WHATSAPP_MODE,
    },
  }),
);

server.on('error', (error: NodeJS.ErrnoException) => {
  log('error', 'server.error', { code: error.code ?? 'UNKNOWN' });
  process.exitCode = 1;
});

server.listen(env.PORT, env.HOST, () => {
  log('info', 'server.listening', { host: env.HOST, port: env.PORT });
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    log('info', 'server.stopping', { signal });
    server.close();
  });
}

import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import type { StaffAuthenticator } from './auth/staff.ts';
import { createAiRoutes } from './ai/routes.ts';
import type { AiService } from './ai/service.ts';
import { createEngagementRoutes } from './engagement/routes.ts';
import type { EngagementRepository } from './engagement/repository.ts';
import type { EngagementService } from './engagement/service.ts';
import { createKnowledgeRoutes } from './knowledge/routes.ts';
import type { KnowledgeRepository } from './knowledge/repository.ts';
import type { CustomerRepository } from './customers/repository.ts';
import { createConversationRoutes } from './conversations/routes.ts';
import type { ConversationRepository } from './conversations/repository.ts';
import { createCrmRoutes } from './crm/routes.ts';
import type { CrmRepository } from './crm/repository.ts';
import { createCampaignRoutes } from './campaigns/routes.ts';
import type { CampaignRepository } from './campaigns/repository.ts';
import { createApiV1 } from './http/api-v1.ts';
import { createErrorHandler, notFound } from './shared/errors.ts';
import type { Logger } from './shared/logger.ts';
import { createWhatsAppRoutes } from './whatsapp/routes.ts';
import type { WhatsAppClient } from './whatsapp/client.ts';
import { MockWhatsAppClient } from './whatsapp/client.ts';
import type { WhatsAppRepository } from './whatsapp/repository.ts';
import { createAnalyticsRoutes } from './analytics/routes.ts';
import type { AnalyticsRepository } from './analytics/repository.ts';

interface AppOptions {
  analyticsRepository?: AnalyticsRepository;
  corsOrigins: string[];
  log: Logger;
  authenticateStaff?: StaffAuthenticator;
  messagingMode?: 'mock_demo' | 'restricted_live_test' | 'production_live';
  customerRepository?: CustomerRepository;
  conversationRepository?: ConversationRepository;
  crmRepository?: CrmRepository;
  knowledgeRepository?: KnowledgeRepository;
  aiService?: AiService;
  engagementRepository?: EngagementRepository;
  engagementService?: EngagementService;
  campaigns?: {
    repository?: CampaignRepository;
    phoneNumberId?: string;
    businessAccountId?: string;
    mode: 'mock' | 'live';
    dailyLimit: number;
    cooldownHours: number;
  };
  whatsapp?: {
    repository?: WhatsAppRepository;
    client?: WhatsAppClient;
    phoneNumberId?: string;
    businessAccountId?: string;
    webhookVerifyToken?: string;
    appSecret?: string;
    mode: 'mock' | 'live';
  };
}

export function createApp({
  analyticsRepository,
  corsOrigins,
  log,
  authenticateStaff,
  messagingMode,
  customerRepository,
  conversationRepository,
  crmRepository,
  knowledgeRepository,
  aiService,
  engagementRepository,
  engagementService,
  campaigns,
  whatsapp,
}: AppOptions) {
  const app = express();
  app.disable('x-powered-by');

  app.use((request, response, next) => {
    const requestId = randomUUID();
    const start = performance.now();
    response.setHeader('X-Request-Id', requestId);
    response.on('finish', () => {
      log('info', 'http.request', {
        requestId,
        method: request.method,
        status: response.statusCode,
        durationMs: Math.round(performance.now() - start),
      });
    });
    next();
  });

  app.use(helmet());
  app.use(cors({ origin: corsOrigins }));
  app.use(
    '/api/v1/webhooks/whatsapp',
    express.raw({ type: 'application/json', limit: '1mb' }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(
    '/api/v1',
    createWhatsAppRoutes({
      ...whatsapp,
      client: whatsapp?.client ?? new MockWhatsAppClient(),
      mode: whatsapp?.mode ?? 'mock',
      authenticate: authenticateStaff,
    }),
  );
  app.use(
    '/api/v1',
    createApiV1(authenticateStaff, customerRepository, messagingMode),
  );
  app.use(
    '/api/v1',
    createAnalyticsRoutes(authenticateStaff, analyticsRepository),
  );
  app.use(
    '/api/v1',
    createConversationRoutes({
      authenticate: authenticateStaff,
      repository: conversationRepository,
      whatsappRepository: whatsapp?.repository,
      client: whatsapp?.client ?? new MockWhatsAppClient(),
      phoneNumberId: whatsapp?.phoneNumberId,
      mode: whatsapp?.mode ?? 'mock',
    }),
  );
  app.use('/api/v1', createCrmRoutes(authenticateStaff, crmRepository));
  app.use(
    '/api/v1',
    createKnowledgeRoutes(authenticateStaff, knowledgeRepository),
  );
  app.use('/api/v1', createAiRoutes(authenticateStaff, aiService));
  app.use(
    '/api/v1',
    createEngagementRoutes(
      authenticateStaff,
      engagementRepository,
      engagementService,
    ),
  );
  app.use(
    '/api/v1',
    createCampaignRoutes({
      ...campaigns,
      authenticate: authenticateStaff,
      mode: campaigns?.mode ?? 'mock',
      dailyLimit: campaigns?.dailyLimit ?? 1000,
      cooldownHours: campaigns?.cooldownHours ?? 24,
    }),
  );
  app.use(notFound);
  app.use(createErrorHandler(log));

  return app;
}

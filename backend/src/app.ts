import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import type { StaffAuthenticator } from './auth/staff.ts';
import type { CustomerRepository } from './customers/repository.ts';
import { createApiV1 } from './http/api-v1.ts';
import { createErrorHandler, notFound } from './shared/errors.ts';
import type { Logger } from './shared/logger.ts';
import { createWhatsAppRoutes } from './whatsapp/routes.ts';
import type { WhatsAppClient } from './whatsapp/client.ts';
import { MockWhatsAppClient } from './whatsapp/client.ts';
import type { WhatsAppRepository } from './whatsapp/repository.ts';

interface AppOptions {
  corsOrigins: string[];
  log: Logger;
  authenticateStaff?: StaffAuthenticator;
  customerRepository?: CustomerRepository;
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
  corsOrigins,
  log,
  authenticateStaff,
  customerRepository,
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
  app.use('/api/v1', createApiV1(authenticateStaff, customerRepository));
  app.use(notFound);
  app.use(createErrorHandler(log));

  return app;
}

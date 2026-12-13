import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import type { StaffAuthenticator } from './auth/staff.ts';
import { createApiV1 } from './http/api-v1.ts';
import { createErrorHandler, notFound } from './shared/errors.ts';
import type { Logger } from './shared/logger.ts';

interface AppOptions {
  corsOrigins: string[];
  log: Logger;
  authenticateStaff?: StaffAuthenticator;
}

export function createApp({ corsOrigins, log, authenticateStaff }: AppOptions) {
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
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/v1', createApiV1(authenticateStaff));
  app.use(notFound);
  app.use(createErrorHandler(log));

  return app;
}

import { Router } from 'express';
import { z } from 'zod';
import { requireStaff } from '../auth/middleware.ts';
import type { StaffAuthenticator } from '../auth/staff.ts';
import { HttpError } from '../shared/errors.ts';
import { validate } from '../shared/validation.ts';
import { actorRateLimit } from '../shared/rate-limit.ts';
import type { EngagementRepository } from './repository.ts';
import type { EngagementService } from './service.ts';

const id = z.uuid();
const empty = z.strictObject({});
export function createEngagementRoutes(
  authenticate?: StaffAuthenticator,
  repository?: EngagementRepository,
  service?: EngagementService,
) {
  const router = Router();
  const engagementLimit = actorRateLimit(10);
  const db = () => {
    if (!repository)
      throw new HttpError(
        503,
        'DATABASE_UNAVAILABLE',
        'Engagement data is unavailable',
      );
    return repository;
  };
  const engine = () => {
    if (!service)
      throw new HttpError(
        503,
        'ENGAGEMENT_UNAVAILABLE',
        'Engagement AI is unavailable',
      );
    return service;
  };
  router.post(
    '/engagement/conversations/:id/process',
    requireStaff(authenticate, 'admin', 'agent'),
    engagementLimit,
    async (request, response) => {
      validate(empty, request.body);
      response.json(await engine().process(validate(id, request.params.id)));
    },
  );
  router.post(
    '/engagement/conversations/:id/memory/refresh',
    requireStaff(authenticate, 'admin', 'agent'),
    engagementLimit,
    async (request, response) => {
      validate(empty, request.body);
      response.json(
        await engine().refreshMemory(validate(id, request.params.id)),
      );
    },
  );
  router.get(
    '/engagement/conversations/:id/decisions',
    requireStaff(authenticate, 'admin', 'agent'),
    async (request, response) => {
      response.json(await db().decisions(validate(id, request.params.id)));
    },
  );
  router.get(
    '/engagement/customers/:id/memories',
    requireStaff(authenticate, 'admin', 'agent'),
    async (request, response) => {
      response.json(await db().memories(validate(id, request.params.id)));
    },
  );
  return router;
}

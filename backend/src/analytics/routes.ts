import { Router } from 'express';
import { z } from 'zod';
import { requireStaff } from '../auth/middleware.ts';
import type { StaffAuthenticator } from '../auth/staff.ts';
import { HttpError } from '../shared/errors.ts';
import { actorRateLimit } from '../shared/rate-limit.ts';
import { parseAnalyticsFilters } from './filters.ts';
import type { AnalyticsRepository } from './repository.ts';

export function createAnalyticsRoutes(
  authenticate?: StaffAuthenticator,
  repository?: AnalyticsRepository,
) {
  const router = Router();
  const analyticsLimit = actorRateLimit(30);
  const db = () => {
    if (!repository)
      throw new HttpError(
        503,
        'DATABASE_UNAVAILABLE',
        'Analytics data is temporarily unavailable',
      );
    return repository;
  };
  for (const kind of [
    'overview',
    'daily-outreach',
    'campaigns',
    'leads',
    'automation',
    'follow-ups',
    'trends',
  ]) {
    router.get(
      `/analytics/${kind}`,
      requireStaff(authenticate, 'admin'),
      analyticsLimit,
      async (request, response) => {
        response.json(
          await db().report(kind, parseAnalyticsFilters(request.query)),
        );
      },
    );
  }
  router.get(
    '/analytics/campaigns/:id',
    requireStaff(authenticate, 'admin'),
    analyticsLimit,
    async (request, response) => {
      const id = z.uuid().safeParse(request.params.id);
      if (!id.success)
        throw new HttpError(400, 'VALIDATION_ERROR', 'Invalid campaign ID');
      response.json(
        await db().report(
          'campaign-detail',
          parseAnalyticsFilters(request.query),
          id.data,
        ),
      );
    },
  );
  return router;
}

import { Router } from 'express';
import { z } from 'zod';
import { requireStaff } from '../auth/middleware.ts';
import type { StaffAuthenticator } from '../auth/staff.ts';
import { HttpError } from '../shared/errors.ts';
import { validate } from '../shared/validation.ts';
import { actorRateLimit } from '../shared/rate-limit.ts';
import type { AiService } from './service.ts';

const emptyBody = z.strictObject({}).optional();
const idSchema = z.uuid();

export function createAiRoutes(
  authenticate?: StaffAuthenticator,
  service?: AiService,
) {
  const router = Router();
  const aiLimit = actorRateLimit(12);
  const ai = () => {
    if (!service)
      throw new HttpError(
        503,
        'AI_UNAVAILABLE',
        'AI analysis is not configured',
      );
    return service;
  };
  for (const [path, method] of [
    ['classify', 'classify'],
    ['draft-reply', 'draftReply'],
    ['summary', 'summarize'],
    ['extract', 'extract'],
  ] as const) {
    router.post(
      `/ai/conversations/:id/${path}`,
      requireStaff(authenticate, 'admin', 'agent'),
      aiLimit,
      async (request, response) => {
        validate(emptyBody, request.body);
        response.json(
          await ai()[method](validate(idSchema, request.params.id)),
        );
      },
    );
  }
  router.post(
    '/ai/leads/:id/qualification',
    requireStaff(authenticate, 'admin', 'agent'),
    aiLimit,
    async (request, response) => {
      validate(emptyBody, request.body);
      response.json(await ai().qualify(validate(idSchema, request.params.id)));
    },
  );
  return router;
}

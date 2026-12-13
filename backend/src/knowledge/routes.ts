import { Router } from 'express';
import { requireStaff } from '../auth/middleware.ts';
import type { StaffAuthenticator, StaffIdentity } from '../auth/staff.ts';
import { HttpError } from '../shared/errors.ts';
import { validate } from '../shared/validation.ts';
import type { KnowledgeRepository } from './repository.ts';
import {
  knowledgeAction,
  knowledgeId,
  knowledgeInput,
  knowledgeList,
} from './validation.ts';

export function createKnowledgeRoutes(
  authenticate?: StaffAuthenticator,
  repository?: KnowledgeRepository,
) {
  const router = Router();
  const db = () => {
    if (!repository)
      throw new HttpError(
        503,
        'DATABASE_UNAVAILABLE',
        'Knowledge articles are temporarily unavailable',
      );
    return repository;
  };
  const id = (value: unknown) => validate(knowledgeId, value);
  const actor = (response: { locals: Record<string, unknown> }) =>
    (response.locals.staff as StaffIdentity).userId;

  router.get(
    '/knowledge',
    requireStaff(authenticate, 'admin'),
    async (request, response) => {
      response.json(await db().list(validate(knowledgeList, request.query)));
    },
  );
  router.post(
    '/knowledge',
    requireStaff(authenticate, 'admin'),
    async (request, response) => {
      const input = validate(knowledgeInput, request.body);
      if (input.expectedVersion !== undefined)
        throw new HttpError(
          400,
          'VALIDATION_ERROR',
          'New articles cannot have a version',
        );
      response.status(201).json(await db().save(input, actor(response)));
    },
  );
  router.get(
    '/knowledge/:id',
    requireStaff(authenticate, 'admin'),
    async (request, response) => {
      response.json(await db().get(id(request.params.id)));
    },
  );
  router.put(
    '/knowledge/:id',
    requireStaff(authenticate, 'admin'),
    async (request, response) => {
      const input = validate(knowledgeInput, request.body);
      if (input.expectedVersion === undefined)
        throw new HttpError(
          400,
          'VALIDATION_ERROR',
          'Expected version is required',
        );
      response.json(
        await db().save(input, actor(response), id(request.params.id)),
      );
    },
  );
  for (const action of ['verify', 'archive'] as const) {
    router.post(
      `/knowledge/:id/${action}`,
      requireStaff(authenticate, 'admin'),
      async (request, response) => {
        const input = validate(knowledgeAction, request.body);
        response.json(
          await db().change(
            id(request.params.id),
            actor(response),
            input.expectedVersion,
            action,
          ),
        );
      },
    );
  }
  return router;
}

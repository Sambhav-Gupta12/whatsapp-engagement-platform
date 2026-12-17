import { Router } from 'express';
import { z } from 'zod';
import { requireStaff } from '../auth/middleware.ts';
import type { StaffAuthenticator, StaffIdentity } from '../auth/staff.ts';
import { HttpError } from '../shared/errors.ts';
import { validate } from '../shared/validation.ts';
import type { CrmRepository } from './repository.ts';
import {
  followUpCreate,
  followUpList,
  followUpSchedule,
  idSchema,
  leadAssignment,
  leadCreate,
  leadIntent,
  leadList,
  leadNote,
  leadStatus,
  paging,
  versionInput,
} from './validation.ts';

export function createCrmRoutes(
  authenticate?: StaffAuthenticator,
  repository?: CrmRepository,
) {
  const router = Router();
  const db = () => {
    if (!repository)
      throw new HttpError(
        503,
        'DATABASE_UNAVAILABLE',
        'CRM data is temporarily unavailable',
      );
    return repository;
  };
  const id = (value: unknown) => validate(idSchema, value);
  const actor = (response: { locals: Record<string, unknown> }) =>
    response.locals.staff as StaffIdentity;

  router.get(
    '/staff',
    requireStaff(authenticate, 'admin', 'agent'),
    async (request, response) => {
      const query = validate(
        paging.extend({ search: z.string().trim().min(1).max(100).optional() }),
        request.query,
      );
      response.json(await db().staff(query.search, query.page, query.pageSize));
    },
  );

  router.get(
    '/leads',
    requireStaff(authenticate, 'admin', 'agent'),
    async (request, response) => {
      response.json(await db().leads(validate(leadList, request.query)));
    },
  );
  router.post(
    '/leads',
    requireStaff(authenticate, 'admin', 'agent'),
    async (request, response) => {
      const input = validate(leadCreate, request.body);
      const staff = actor(response);
      const assigneeId =
        input.assigneeId === undefined && staff.role === 'agent'
          ? staff.userId
          : (input.assigneeId ?? null);
      response
        .status(201)
        .json(await db().createLead(input, staff.userId, assigneeId));
    },
  );
  router.get(
    '/leads/:id',
    requireStaff(authenticate, 'admin', 'agent'),
    async (request, response) => {
      response.json(await db().lead(id(request.params.id)));
    },
  );
  router.get(
    '/leads/:id/activities',
    requireStaff(authenticate, 'admin', 'agent'),
    async (request, response) => {
      response.json(
        await db().leadActivities(
          id(request.params.id),
          validate(paging, request.query),
        ),
      );
    },
  );
  router.patch(
    '/leads/:id/status',
    requireStaff(authenticate, 'admin', 'agent'),
    async (request, response) => {
      const input = validate(leadStatus, request.body);
      response.json(
        await db().changeLead({
          id: id(request.params.id),
          actor: actor(response).userId,
          expectedVersion: input.expectedVersion,
          action: 'status',
          value: input.status,
          note: input.lostReason,
        }),
      );
    },
  );
  router.patch(
    '/leads/:id/intent',
    requireStaff(authenticate, 'admin', 'agent'),
    async (request, response) => {
      const input = validate(leadIntent, request.body);
      response.json(
        await db().changeLead({
          id: id(request.params.id),
          actor: actor(response).userId,
          expectedVersion: input.expectedVersion,
          action: 'intent',
          value: input.purchaseIntent,
        }),
      );
    },
  );
  router.patch(
    '/leads/:id/assignment',
    requireStaff(authenticate, 'admin'),
    async (request, response) => {
      const input = validate(leadAssignment, request.body);
      response.json(
        await db().changeLead({
          id: id(request.params.id),
          actor: actor(response).userId,
          expectedVersion: input.expectedVersion,
          action: 'assign',
          value: input.assigneeId,
        }),
      );
    },
  );
  router.get(
    '/leads/:id/evidence',
    requireStaff(authenticate, 'admin', 'agent'),
    async (request, response) => {
      response.json(await db().leadEvidence(id(request.params.id)));
    },
  );
  router.post(
    '/leads/:id/notes',
    requireStaff(authenticate, 'admin', 'agent'),
    async (request, response) => {
      const input = validate(leadNote, request.body);
      response.json(
        await db().changeLead({
          id: id(request.params.id),
          actor: actor(response).userId,
          expectedVersion: input.expectedVersion,
          action: 'note',
          note: input.note,
        }),
      );
    },
  );

  router.get(
    '/follow-ups',
    requireStaff(authenticate, 'admin', 'agent'),
    async (request, response) => {
      response.json(
        await db().followUps(validate(followUpList, request.query)),
      );
    },
  );
  router.get(
    '/follow-ups/:id/execution',
    requireStaff(authenticate, 'admin', 'agent'),
    async (request, response) => {
      response.json(await db().followUpExecution(id(request.params.id)));
    },
  );
  router.post(
    '/follow-ups',
    requireStaff(authenticate, 'admin', 'agent'),
    async (request, response) => {
      const input = validate(followUpCreate, request.body);
      const staff = actor(response);
      const assigneeId =
        input.assigneeId === undefined && staff.role === 'agent'
          ? staff.userId
          : (input.assigneeId ?? null);
      response
        .status(201)
        .json(await db().createFollowUp(input, staff.userId, assigneeId));
    },
  );
  router.patch(
    '/follow-ups/:id/schedule',
    requireStaff(authenticate, 'admin', 'agent'),
    async (request, response) => {
      const input = validate(followUpSchedule, request.body);
      response.json(
        await db().changeFollowUp({
          id: id(request.params.id),
          actor: actor(response).userId,
          expectedVersion: input.expectedVersion,
          action: 'reschedule',
          dueAt: input.dueAt,
        }),
      );
    },
  );
  for (const action of ['cancel', 'complete'] as const) {
    router.post(
      `/follow-ups/:id/${action}`,
      requireStaff(authenticate, 'admin', 'agent'),
      async (request, response) => {
        const input = validate(versionInput, request.body);
        response.json(
          await db().changeFollowUp({
            id: id(request.params.id),
            actor: actor(response).userId,
            expectedVersion: input.expectedVersion,
            action,
          }),
        );
      },
    );
  }
  return router;
}

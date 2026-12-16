import { Router } from 'express';
import { requireStaff } from '../auth/middleware.ts';
import type { StaffAuthenticator, StaffIdentity } from '../auth/staff.ts';
import { HttpError } from '../shared/errors.ts';
import { validate } from '../shared/validation.ts';
import { actorRateLimit } from '../shared/rate-limit.ts';
import type { CampaignRepository } from './repository.ts';
import {
  campaignId,
  campaignInput,
  campaignList,
  campaignSchedule,
  recurringInput,
  recurringUpdate,
  recurringStatus,
} from './validation.ts';

interface Options {
  authenticate?: StaffAuthenticator;
  repository?: CampaignRepository;
  phoneNumberId?: string;
  businessAccountId?: string;
  mode: 'mock' | 'live';
  dailyLimit: number;
  cooldownHours: number;
}

export function createCampaignRoutes(options: Options) {
  const router = Router();
  const campaignLimit = actorRateLimit(20);
  const db = () => {
    if (!options.repository)
      throw new HttpError(
        503,
        'DATABASE_UNAVAILABLE',
        'Campaign data is temporarily unavailable',
      );
    return options.repository;
  };
  const id = (value: unknown) => validate(campaignId, value);
  const list = (query: unknown) => validate(campaignList, query);

  router.get(
    '/campaigns',
    requireStaff(options.authenticate, 'admin'),
    async (request, response) => {
      response.json(await db().list(list(request.query)));
    },
  );
  router.get(
    '/campaigns/recurring',
    requireStaff(options.authenticate, 'admin'),
    async (request, response) =>
      response.json(await db().recurringList(list(request.query))),
  );
  router.post(
    '/campaigns/recurring',
    requireStaff(options.authenticate, 'admin'),
    campaignLimit,
    async (request, response) => {
      const input = validate(recurringInput, request.body);
      const actor = (response.locals.staff as StaffIdentity).userId;
      response.status(201).json(await db().saveRecurring(input, actor));
    },
  );
  router.get(
    '/campaigns/recurring/:id',
    requireStaff(options.authenticate, 'admin'),
    async (request, response) =>
      response.json(await db().recurringGet(id(request.params.id))),
  );
  router.put(
    '/campaigns/recurring/:id',
    requireStaff(options.authenticate, 'admin'),
    campaignLimit,
    async (request, response) => {
      const input = validate(recurringUpdate, request.body);
      const actor = (response.locals.staff as StaffIdentity).userId;
      response.json(
        await db().saveRecurring(
          input,
          actor,
          id(request.params.id),
          input.expectedVersion,
        ),
      );
    },
  );
  router.get(
    '/campaigns/recurring/:id/occurrences',
    requireStaff(options.authenticate, 'admin'),
    async (request, response) =>
      response.json(
        await db().recurringOccurrences(
          id(request.params.id),
          list(request.query),
        ),
      ),
  );
  for (const action of ['pause', 'resume', 'disable'] as const) {
    router.post(
      `/campaigns/recurring/:id/${action}`,
      requireStaff(options.authenticate, 'admin'),
      campaignLimit,
      async (request, response) => {
        const input = validate(recurringStatus, request.body);
        const actor = (response.locals.staff as StaffIdentity).userId;
        response.json(
          await db().recurringStatus(
            id(request.params.id),
            action,
            actor,
            input.expectedVersion,
          ),
        );
      },
    );
  }
  router.post(
    '/campaigns',
    requireStaff(options.authenticate, 'admin'),
    campaignLimit,
    async (request, response) => {
      const input = validate(campaignInput, request.body);
      const staff = response.locals.staff as StaffIdentity;
      const campaignId = await db().save(input, staff.userId);
      response.status(201).json({ id: campaignId });
    },
  );
  router.get(
    '/campaigns/:id',
    requireStaff(options.authenticate, 'admin'),
    async (request, response) => {
      response.json(await db().get(id(request.params.id)));
    },
  );
  router.put(
    '/campaigns/:id',
    requireStaff(options.authenticate, 'admin'),
    campaignLimit,
    async (request, response) => {
      const input = validate(campaignInput, request.body);
      const staff = response.locals.staff as StaffIdentity;
      response.json({
        id: await db().save(input, staff.userId, id(request.params.id)),
      });
    },
  );
  router.delete(
    '/campaigns/:id',
    requireStaff(options.authenticate, 'admin'),
    async (request, response) => {
      await db().delete(id(request.params.id));
      response.status(204).send();
    },
  );
  for (const path of ['preview', 'dry-run']) {
    router.get(
      `/campaigns/:id/${path}`,
      requireStaff(options.authenticate, 'admin'),
      async (request, response) => {
        response.json(
          await db().preview(
            id(request.params.id),
            options.mode,
            options.dailyLimit,
            options.cooldownHours,
          ),
        );
      },
    );
  }
  router.get(
    '/campaigns/:id/recipients',
    requireStaff(options.authenticate, 'admin'),
    async (request, response) => {
      response.json(
        await db().recipients(id(request.params.id), list(request.query)),
      );
    },
  );
  router.post(
    '/campaigns/:id/schedule',
    requireStaff(options.authenticate, 'admin'),
    campaignLimit,
    async (request, response) => {
      if (!options.phoneNumberId)
        throw new HttpError(
          503,
          'WHATSAPP_UNAVAILABLE',
          'WhatsApp number is not configured',
        );
      const input = validate(campaignSchedule, request.body);
      response.json({
        recipientCount: await db().schedule(
          id(request.params.id),
          input.scheduledAt,
          options.phoneNumberId,
          options.businessAccountId ?? null,
          options.mode,
        ),
      });
    },
  );
  for (const action of ['pause', 'resume', 'cancel'] as const) {
    router.post(
      `/campaigns/:id/${action}`,
      requireStaff(options.authenticate, 'admin'),
      async (request, response) => {
        response.json({
          status: await db().changeStatus(id(request.params.id), action),
        });
      },
    );
  }
  return router;
}

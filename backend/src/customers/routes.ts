import { Router, text as textBody } from 'express';
import { z } from 'zod';
import { requireStaff } from '../auth/middleware.ts';
import type { StaffAuthenticator, StaffIdentity } from '../auth/staff.ts';
import { HttpError } from '../shared/errors.ts';
import { validate } from '../shared/validation.ts';
import { parseCustomerCsv } from './import.ts';
import type { CustomerRepository } from './repository.ts';
import {
  consentInput,
  contactPreferencesInput,
  customerInput,
  customerList,
  customerUpdate,
  importOptions,
  normalizePhone,
  segmentIds,
  segmentInput,
} from './validation.ts';

const customerId = z.strictObject({ id: z.uuid() });
const restrictionId = z.strictObject({ id: z.uuid(), restrictionId: z.uuid() });
const resolutionInput = z.strictObject({
  reason: z.string().trim().min(3).max(500),
});

function staff(response: { locals: Record<string, unknown> }) {
  return response.locals.staff as StaffIdentity;
}

export function createCustomerRoutes(
  authenticate: StaffAuthenticator | undefined,
  repository: CustomerRepository | undefined,
) {
  const router = Router();
  const read = requireStaff(authenticate, 'admin', 'agent');
  const admin = requireStaff(authenticate, 'admin');

  function db() {
    if (!repository)
      throw new HttpError(
        503,
        'DATABASE_UNAVAILABLE',
        'Customer data is temporarily unavailable',
      );
    return repository;
  }

  router.get('/customers', read, async (request, response) => {
    const query = validate(customerList, request.query);
    const result = await db().list(query);
    response.json({ ...result, page: query.page, pageSize: query.pageSize });
  });

  router.post('/customers', admin, async (request, response) => {
    const input = validate(customerInput, request.body);
    const id = await db().save({
      ...input,
      phoneE164: normalizePhone(input.phone, input.defaultCountry),
      actor: staff(response).userId,
      activity: 'created',
    });
    response.status(201).json({ customer: await db().get(id) });
  });

  router.post(
    '/customers/import',
    admin,
    textBody({ type: 'text/csv', limit: '200kb' }),
    async (request, response) => {
      if (typeof request.body !== 'string') {
        throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send text/csv');
      }
      const options = validate(importOptions, {
        defaultCountry: request.query.defaultCountry,
        isTest:
          request.query.isTest === undefined
            ? false
            : request.query.isTest === 'true'
              ? true
              : request.query.isTest === 'false'
                ? false
                : request.query.isTest,
      });
      const rows = parseCustomerCsv(
        request.body,
        options.defaultCountry,
        options.isTest,
      );
      const result = { created: 0, duplicates: [] as number[] };
      for (const [index, row] of rows.entries()) {
        try {
          await db().save({
            ...row,
            preferences: {},
            status: 'active',
            actor: staff(response).userId,
            activity: 'imported',
          });
          result.created++;
        } catch (error) {
          if (error instanceof HttpError && error.code === 'DUPLICATE') {
            result.duplicates.push(index + 2);
            continue;
          }
          throw error;
        }
      }
      response.json(result);
    },
  );

  router.get('/customers/:id', read, async (request, response) => {
    const { id } = validate(customerId, request.params);
    response.json({ customer: await db().get(id) });
  });

  router.put('/customers/:id', admin, async (request, response) => {
    const { id } = validate(customerId, request.params);
    const input = validate(customerUpdate, request.body);
    await db().save({
      ...input,
      id,
      phoneE164: normalizePhone(input.phone, input.defaultCountry),
      actor: staff(response).userId,
      activity: input.status === 'archived' ? 'archived' : 'updated',
    });
    response.json({ customer: await db().get(id) });
  });

  router.delete('/customers/:id', admin, async (request, response) => {
    const { id } = validate(customerId, request.params);
    await db().archive(id, staff(response).userId);
    response.status(204).end();
  });

  router.get('/customers/:id/activities', read, async (request, response) => {
    const { id } = validate(customerId, request.params);
    const { page, pageSize } = validate(
      customerList.pick({ page: true, pageSize: true }),
      request.query,
    );
    await db().get(id);
    response.json(await db().activity(id, page, pageSize));
  });

  router.get('/customers/:id/consent', read, async (request, response) => {
    const { id } = validate(customerId, request.params);
    await db().get(id);
    response.json({ events: await db().consent(id) });
  });

  router.get(
    '/customers/:id/contact-preferences',
    read,
    async (request, response) => {
      const { id } = validate(customerId, request.params);
      response.json({
        contactPreferences: await db().getContactPreferences(id),
      });
    },
  );

  router.put(
    '/customers/:id/contact-preferences',
    admin,
    async (request, response) => {
      const { id } = validate(customerId, request.params);
      const input = validate(contactPreferencesInput, request.body);
      response.json({
        contactPreferences: await db().saveContactPreferences(
          id,
          input,
          staff(response).userId,
        ),
      });
    },
  );

  router.post('/customers/:id/consent', read, async (request, response) => {
    const { id } = validate(customerId, request.params);
    const input = validate(consentInput, request.body);
    if (input.decision === 'granted' && staff(response).role !== 'admin') {
      throw new HttpError(
        403,
        'FORBIDDEN',
        'Only admins can record consent grants',
      );
    }
    const eventId = await db().recordConsent(id, input, staff(response).userId);
    response.status(201).json({ eventId });
  });

  router.get(
    '/customers/:id/marketing-restrictions',
    read,
    async (request, response) => {
      const { id } = validate(customerId, request.params);
      await db().get(id);
      response.json({ restrictions: await db().marketingRestrictions(id) });
    },
  );

  router.post(
    '/customers/:id/marketing-restrictions/:restrictionId/resolve',
    admin,
    async (request, response) => {
      const { id, restrictionId: itemId } = validate(
        restrictionId,
        request.params,
      );
      const { reason } = validate(resolutionInput, request.body);
      response.json({
        restriction: await db().resolveMarketingRestriction(
          id,
          itemId,
          staff(response).userId,
          reason,
        ),
      });
    },
  );

  router.get('/segments', read, async (_request, response) => {
    response.json({ segments: await db().listSegments() });
  });

  router.get('/tags', read, async (_request, response) => {
    response.json({ tags: await db().listTags() });
  });

  router.post('/segments', admin, async (request, response) => {
    const input = validate(segmentInput, request.body);
    response.status(201).json({ segment: await db().createSegment(input) });
  });

  router.put('/segments/:id', admin, async (request, response) => {
    const { id } = validate(customerId, request.params);
    const input = validate(segmentInput, request.body);
    response.json({ segment: await db().updateSegment(id, input) });
  });

  router.put('/customers/:id/segments', admin, async (request, response) => {
    const { id } = validate(customerId, request.params);
    const input = validate(segmentIds, request.body);
    await db().setSegments(id, input.segmentIds, staff(response).userId);
    response.json({ customer: await db().get(id) });
  });

  return router;
}

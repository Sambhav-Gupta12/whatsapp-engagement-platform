import { Router, raw } from 'express';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { requireStaff } from '../auth/middleware.ts';
import type { StaffAuthenticator, StaffIdentity } from '../auth/staff.ts';
import { HttpError } from '../shared/errors.ts';
import { validate } from '../shared/validation.ts';
import { actorRateLimit } from '../shared/rate-limit.ts';
import type { WhatsAppClient } from './client.ts';
import { sendFailureCode } from './outcome.ts';
import { parseWebhook, verifySignature } from './events.ts';
import type { WhatsAppRepository } from './repository.ts';
import { policySettingsInput } from './policy-settings.ts';

const sendInput = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('text'),
    customerId: z.uuid(),
    body: z.string().trim().min(1).max(4096),
  }),
  z.strictObject({
    type: z.literal('template'),
    customerId: z.uuid(),
    templateId: z.uuid(),
    components: z.array(z.unknown()).max(20).default([]),
  }),
]);

interface WhatsAppRoutesOptions {
  authenticate?: StaffAuthenticator;
  repository?: WhatsAppRepository;
  client: WhatsAppClient;
  phoneNumberId?: string;
  businessAccountId?: string;
  webhookVerifyToken?: string;
  appSecret?: string;
  mode: 'mock' | 'live';
}

export function createWhatsAppRoutes(options: WhatsAppRoutesOptions) {
  const router = Router();
  const outboundLimit = actorRateLimit(20);
  const reconciliationInput = z.strictObject({
    resolution: z.enum(['accepted', 'rejected']),
    providerMessageId: z.string().trim().min(1).max(255).optional(),
    evidence: z.string().trim().min(8).max(500),
  });
  function db() {
    if (!options.repository)
      throw new HttpError(
        503,
        'DATABASE_UNAVAILABLE',
        'WhatsApp data is temporarily unavailable',
      );
    return options.repository;
  }

  router.get('/webhooks/whatsapp', (request, response) => {
    if (!options.webhookVerifyToken)
      throw new HttpError(
        503,
        'WEBHOOK_UNAVAILABLE',
        'Webhook is not configured',
      );
    if (
      request.query['hub.mode'] !== 'subscribe' ||
      request.query['hub.verify_token'] !== options.webhookVerifyToken ||
      typeof request.query['hub.challenge'] !== 'string'
    ) {
      throw new HttpError(
        403,
        'WEBHOOK_VERIFICATION_FAILED',
        'Webhook verification failed',
      );
    }
    response.type('text/plain').send(request.query['hub.challenge']);
  });

  router.post(
    '/webhooks/whatsapp',
    raw({ type: 'application/json', limit: '1mb' }),
    async (request, response) => {
      if (!options.appSecret)
        throw new HttpError(
          503,
          'WEBHOOK_UNAVAILABLE',
          'Webhook is not configured',
        );
      if (
        !Buffer.isBuffer(request.body) ||
        !verifySignature(
          request.body,
          request.get('X-Hub-Signature-256'),
          options.appSecret,
        )
      ) {
        throw new HttpError(
          403,
          'INVALID_SIGNATURE',
          'Webhook signature is invalid',
        );
      }
      let events;
      try {
        events = parseWebhook(request.body);
      } catch {
        throw new HttpError(
          400,
          'INVALID_WEBHOOK',
          'Webhook payload is invalid',
        );
      }
      if (events.length) await db().enqueue(events);
      response.status(200).json({ received: true });
    },
  );

  router.get(
    '/whatsapp/templates',
    requireStaff(options.authenticate, 'admin'),
    async (_request, response) => {
      if (!options.businessAccountId)
        throw new HttpError(
          503,
          'WHATSAPP_UNAVAILABLE',
          'WhatsApp account is not configured',
        );
      const templates = await options.client.getTemplates(
        options.businessAccountId,
      );
      await db().syncTemplates(options.businessAccountId, templates);
      response.json({ templates });
    },
  );

  router.get(
    '/whatsapp/templates/stored',
    requireStaff(options.authenticate, 'admin'),
    async (_request, response) => {
      if (!options.businessAccountId)
        throw new HttpError(
          503,
          'WHATSAPP_UNAVAILABLE',
          'WhatsApp account is not configured',
        );
      response.json({
        templates: await db().storedTemplates(options.businessAccountId),
      });
    },
  );

  router.get(
    '/whatsapp/outcomes/uncertain',
    requireStaff(options.authenticate, 'admin'),
    async (_request, response) => {
      response.json({ items: await db().unresolved() });
    },
  );
  router.get(
    '/admin/operations',
    requireStaff(options.authenticate, 'admin'),
    async (request, response) => {
      const limit = validate(
        z.coerce.number().int().min(1).max(100).default(50),
        request.query.limit,
      );
      response.json(await db().operationalStatus(limit));
    },
  );

  router.get(
    '/admin/communication-policy',
    requireStaff(options.authenticate, 'admin'),
    async (_request, response) => {
      response.json(await db().policySettings());
    },
  );
  router.put(
    '/admin/communication-policy',
    requireStaff(options.authenticate, 'admin'),
    async (request, response) => {
      const input = validate(policySettingsInput, request.body);
      response.json(
        await db().updatePolicySettings(
          input,
          (response.locals.staff as StaffIdentity).userId,
        ),
      );
    },
  );
  router.post(
    '/whatsapp/outcomes/:id/reconcile',
    requireStaff(options.authenticate, 'admin'),
    async (request, response) => {
      const messageId = validate(z.uuid(), request.params.id);
      const input = validate(reconciliationInput, request.body);
      response.json(
        await db().reconcile({
          messageId,
          actor: (response.locals.staff as StaffIdentity).userId,
          ...input,
        }),
      );
    },
  );

  router.post(
    '/whatsapp/messages',
    requireStaff(options.authenticate, 'admin', 'agent'),
    outboundLimit,
    async (request, response) => {
      if (!options.phoneNumberId)
        throw new HttpError(
          503,
          'WHATSAPP_UNAVAILABLE',
          'WhatsApp number is not configured',
        );
      const key = request.get('Idempotency-Key');
      if (!key || !/^[a-zA-Z0-9_-]{8,128}$/.test(key)) {
        throw new HttpError(
          400,
          'INVALID_IDEMPOTENCY_KEY',
          'A valid Idempotency-Key header is required',
        );
      }
      const input = validate(sendInput, request.body);
      const staff = response.locals.staff as StaffIdentity;
      const fingerprint = createHash('sha256')
        .update(
          JSON.stringify({
            input,
            actor: staff.userId,
            phoneNumberId: options.phoneNumberId,
            mode: options.mode,
          }),
        )
        .digest('hex');
      const reserved = await db().reserve({
        customerId: input.customerId,
        phoneNumberId: options.phoneNumberId,
        templateId: input.type === 'template' ? input.templateId : undefined,
        body: input.type === 'text' ? input.body : undefined,
        sendKey: key,
        actor: staff.userId,
        mode: options.mode,
        fingerprint,
        businessAccountId: options.businessAccountId,
        components: input.type === 'template' ? input.components : [],
      });
      if (!reserved.created) {
        response.status(200).json({ messageId: reserved.id, duplicate: true });
        return;
      }
      try {
        const to = reserved.phone_e164!.slice(1);
        const providerId =
          input.type === 'text'
            ? await options.client.sendText(
                options.phoneNumberId,
                to,
                reserved.body!,
              )
            : await options.client.sendTemplate(
                options.phoneNumberId,
                to,
                reserved.template_name!,
                reserved.template_language!,
                reserved.components ?? [],
              );
        await db().finishSend(reserved.id, providerId, null);
      } catch (error) {
        const outcome = sendFailureCode(error);
        await db().finishSend(reserved.id, null, outcome);
        if (outcome !== 'UNCERTAIN') {
          throw new HttpError(
            502,
            'META_API_ERROR',
            'WhatsApp API request failed',
          );
        }
        response
          .status(202)
          .json({ messageId: reserved.id, outcome: 'uncertain' });
        return;
      }
      response.status(201).json({ messageId: reserved.id, mode: options.mode });
    },
  );

  return router;
}

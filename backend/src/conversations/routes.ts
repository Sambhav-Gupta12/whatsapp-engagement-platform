import { createHash } from 'node:crypto';
import { Router } from 'express';
import { requireStaff } from '../auth/middleware.ts';
import type { StaffAuthenticator, StaffIdentity } from '../auth/staff.ts';
import { HttpError } from '../shared/errors.ts';
import { validate } from '../shared/validation.ts';
import type { WhatsAppClient } from '../whatsapp/client.ts';
import { WhatsAppApiError } from '../whatsapp/client.ts';
import type { WhatsAppRepository } from '../whatsapp/repository.ts';
import type { ConversationRepository } from './repository.ts';
import {
  assignmentSchema,
  conversationListSchema,
  idSchema,
  pagingSchema,
  replySchema,
  statusSchema,
  takeoverSchema,
  versionInputSchema,
} from './validation.ts';

interface Options {
  authenticate?: StaffAuthenticator;
  repository?: ConversationRepository;
  whatsappRepository?: WhatsAppRepository;
  client: WhatsAppClient;
  phoneNumberId?: string;
  mode: 'mock' | 'live';
}

export function createConversationRoutes(options: Options) {
  const router = Router();
  const db = () => {
    if (!options.repository)
      throw new HttpError(
        503,
        'DATABASE_UNAVAILABLE',
        'Conversation data is temporarily unavailable',
      );
    return options.repository;
  };
  const sender = () => {
    if (!options.whatsappRepository || !options.phoneNumberId)
      throw new HttpError(
        503,
        'WHATSAPP_UNAVAILABLE',
        'WhatsApp sending is not configured',
      );
    return options.whatsappRepository;
  };
  const id = (value: unknown) => validate(idSchema, value);
  const paging = (value: unknown) => validate(pagingSchema, value);
  const actor = (response: { locals: Record<string, unknown> }) =>
    (response.locals.staff as StaffIdentity).userId;

  router.get(
    '/conversations',
    requireStaff(options.authenticate, 'admin', 'agent'),
    async (request, response) => {
      response.json(
        await db().list(validate(conversationListSchema, request.query)),
      );
    },
  );
  router.get(
    '/conversations/:id',
    requireStaff(options.authenticate, 'admin', 'agent'),
    async (request, response) => {
      response.json(await db().get(id(request.params.id)));
    },
  );
  router.get(
    '/conversations/:id/messages',
    requireStaff(options.authenticate, 'admin', 'agent'),
    async (request, response) => {
      response.json(
        await db().messages(id(request.params.id), paging(request.query)),
      );
    },
  );
  router.get(
    '/customers/:id/messages',
    requireStaff(options.authenticate, 'admin', 'agent'),
    async (request, response) => {
      response.json(
        await db().customerMessages(
          id(request.params.id),
          paging(request.query),
        ),
      );
    },
  );
  router.post(
    '/conversations/:id/read',
    requireStaff(options.authenticate, 'admin', 'agent'),
    async (request, response) => {
      const input = validate(versionInputSchema, request.body);
      response.json(
        await db().change({
          id: id(request.params.id),
          actor: actor(response),
          expectedVersion: input.expectedVersion,
          action: 'read',
        }),
      );
    },
  );
  router.post(
    '/conversations/:id/assignment',
    requireStaff(options.authenticate, 'admin'),
    async (request, response) => {
      const input = validate(assignmentSchema, request.body);
      response.json(
        await db().change({
          id: id(request.params.id),
          actor: actor(response),
          expectedVersion: input.expectedVersion,
          action: 'assign',
          value: input.assigneeId,
        }),
      );
    },
  );
  router.patch(
    '/conversations/:id/status',
    requireStaff(options.authenticate, 'admin', 'agent'),
    async (request, response) => {
      const input = validate(statusSchema, request.body);
      response.json(
        await db().change({
          id: id(request.params.id),
          actor: actor(response),
          expectedVersion: input.expectedVersion,
          action: 'status',
          value: input.status,
        }),
      );
    },
  );
  router.post(
    '/conversations/:id/takeover',
    requireStaff(options.authenticate, 'admin', 'agent'),
    async (request, response) => {
      const input = validate(takeoverSchema, request.body);
      response.json(
        await db().change({
          id: id(request.params.id),
          actor: actor(response),
          expectedVersion: input.expectedVersion,
          action: 'takeover',
          reason: input.reason,
          summary: input.summary,
        }),
      );
    },
  );
  router.post(
    '/conversations/:id/return-to-automation',
    requireStaff(options.authenticate, 'admin', 'agent'),
    async (request, response) => {
      const input = validate(versionInputSchema, request.body);
      response.json(
        await db().change({
          id: id(request.params.id),
          actor: actor(response),
          expectedVersion: input.expectedVersion,
          action: 'return',
        }),
      );
    },
  );
  router.post(
    '/conversations/:id/replies',
    requireStaff(options.authenticate, 'admin', 'agent'),
    async (request, response) => {
      const repository = sender();
      const conversationId = id(request.params.id);
      const input = validate(replySchema, request.body);
      const sendKey = request.get('Idempotency-Key');
      if (!sendKey || !/^[a-zA-Z0-9_-]{8,128}$/.test(sendKey))
        throw new HttpError(
          400,
          'INVALID_IDEMPOTENCY_KEY',
          'A valid Idempotency-Key header is required',
        );
      const staffId = actor(response);
      const fingerprint = createHash('sha256')
        .update(
          JSON.stringify({
            conversationId,
            body: input.body,
            actor: staffId,
            mode: options.mode,
            phoneNumberId: options.phoneNumberId,
          }),
        )
        .digest('hex');
      const reserved = await db().reserveReply({
        id: conversationId,
        actor: staffId,
        body: input.body,
        sendKey,
        mode: options.mode,
        fingerprint,
        phoneNumberId: options.phoneNumberId!,
      });
      if (!reserved.created) {
        response.status(200).json({ messageId: reserved.id, duplicate: true });
        return;
      }
      let providerId: string;
      try {
        providerId = await options.client.sendText(
          reserved.phone_number_id,
          reserved.phone_e164!.slice(1),
          input.body,
        );
      } catch (error) {
        if (
          error instanceof WhatsAppApiError &&
          error.status >= 400 &&
          error.status < 500 &&
          error.status !== 429
        ) {
          await repository.finishSend(
            reserved.id,
            null,
            error.providerCode?.toString() ?? 'PROVIDER_REJECTED',
          );
          throw new HttpError(
            502,
            'META_API_ERROR',
            'WhatsApp API rejected the reply',
          );
        }
        await db().uncertainReply(reserved.id);
        response
          .status(202)
          .json({ messageId: reserved.id, outcome: 'uncertain' });
        return;
      }
      await repository.finishSend(reserved.id, providerId, null);
      response.status(201).json({ messageId: reserved.id, mode: options.mode });
    },
  );

  return router;
}

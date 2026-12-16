import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { classifyCommunicationRestriction } from './opt-out.ts';

const inbound = z.object({
  id: z.string().min(1),
  from: z.string().regex(/^[1-9]\d{1,14}$/),
  timestamp: z.string().regex(/^\d{10,}$/),
  type: z.string().min(1),
  text: z.object({ body: z.string().max(4096) }).optional(),
  context: z.object({ id: z.string().min(1) }).optional(),
});
const status = z.object({
  id: z.string().min(1),
  status: z.enum(['sent', 'delivered', 'read', 'failed']),
  timestamp: z.string().regex(/^\d{10,}$/),
  errors: z.array(z.object({ code: z.number().optional() })).optional(),
});
const payloadSchema = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          field: z.string(),
          value: z.object({
            metadata: z
              .object({ phone_number_id: z.string().min(1) })
              .optional(),
            messages: z.array(inbound).optional(),
            statuses: z.array(status).optional(),
          }),
        }),
      ),
    }),
  ),
});

export type WebhookEvent = {
  key: string;
  type: 'inbound' | 'status';
  message_id: string;
  phone_number_id?: string;
  from?: string;
  timestamp: string;
  message_type?: string;
  body?: string;
  reply_to_provider_message_id?: string;
  status?: string;
  failure_code?: string;
  restriction?: 'global_opt_out' | 'marketing_opt_out' | 'marketing_hold';
};

export function verifySignature(
  rawBody: Buffer,
  header: string | undefined,
  secret: string,
): boolean {
  if (!header || !/^sha256=[a-f0-9]{64}$/i.test(header) || !secret)
    return false;
  const supplied = Buffer.from(header.slice(7), 'hex');
  const expected = createHmac('sha256', secret).update(rawBody).digest();
  return timingSafeEqual(supplied, expected);
}

export function parseWebhook(rawBody: Buffer): WebhookEvent[] {
  const parsed = payloadSchema.safeParse(
    JSON.parse(rawBody.toString('utf8')) as unknown,
  );
  if (!parsed.success) throw new Error('Invalid WhatsApp webhook payload');
  const events: WebhookEvent[] = [];
  for (const entry of parsed.data.entry)
    for (const change of entry.changes) {
      if (change.field !== 'messages') continue;
      const phoneNumberId = change.value.metadata?.phone_number_id;
      for (const message of change.value.messages ?? []) {
        if (!phoneNumberId) throw new Error('Missing business phone number ID');
        events.push({
          key: `in:${message.id}`,
          type: 'inbound',
          message_id: message.id,
          phone_number_id: phoneNumberId,
          from: message.from,
          timestamp: message.timestamp,
          message_type: message.type,
          body: message.type === 'text' ? message.text?.body : undefined,
          reply_to_provider_message_id: message.context?.id,
          restriction:
            message.type === 'text' && message.text?.body
              ? (classifyCommunicationRestriction(message.text.body) ??
                undefined)
              : undefined,
        });
      }
      for (const item of change.value.statuses ?? []) {
        events.push({
          key: `status:${item.id}:${item.status}`,
          type: 'status',
          message_id: item.id,
          timestamp: item.timestamp,
          status: item.status,
          failure_code: item.errors?.[0]?.code?.toString(),
        });
      }
    }
  return events;
}

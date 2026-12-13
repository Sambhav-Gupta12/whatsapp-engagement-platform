import { z } from 'zod';

export const idSchema = z.uuid();
export const versionSchema = z.number().int().positive();
export const pagingSchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export const conversationListSchema = pagingSchema.extend({
  status: z.enum(['open', 'closed']).optional(),
  automationMode: z.enum(['auto', 'human']).optional(),
  assignedTo: z.union([z.uuid(), z.literal('unassigned')]).optional(),
  customerId: z.uuid().optional(),
  unreadOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
export const assignmentSchema = z.strictObject({
  expectedVersion: versionSchema,
  assigneeId: z.uuid().nullable(),
});
export const statusSchema = z.strictObject({
  expectedVersion: versionSchema,
  status: z.enum(['open', 'closed']),
});
export const versionInputSchema = z.strictObject({
  expectedVersion: versionSchema,
});
export const takeoverSchema = versionInputSchema.extend({
  reason: z.string().trim().min(1).max(200),
  summary: z.string().trim().min(1).max(2000),
});
export const replySchema = z.strictObject({
  body: z.string().trim().min(1).max(4096),
});

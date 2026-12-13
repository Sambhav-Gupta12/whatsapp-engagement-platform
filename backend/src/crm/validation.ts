import { z } from 'zod';

export const idSchema = z.uuid();
const version = z.number().int().positive();
export const paging = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export const leadList = paging.extend({
  customerId: z.uuid().optional(),
  status: z
    .enum(['new', 'contacted', 'qualified', 'converted', 'lost'])
    .optional(),
  intent: z.enum(['unknown', 'low', 'medium', 'high']).optional(),
  assignedTo: z.union([z.uuid(), z.literal('unassigned')]).optional(),
});
export const leadCreate = z.strictObject({
  customerId: z.uuid(),
  campaignRecipientId: z.uuid().optional(),
  assigneeId: z.uuid().nullable().optional(),
  purchaseIntent: z
    .enum(['unknown', 'low', 'medium', 'high'])
    .default('unknown'),
});
export const leadStatus = z
  .strictObject({
    expectedVersion: version,
    status: z.enum(['contacted', 'qualified', 'converted', 'lost']),
    lostReason: z.string().trim().min(1).max(1000).optional(),
  })
  .superRefine((value, context) => {
    if (value.status === 'lost' && !value.lostReason)
      context.addIssue({
        code: 'custom',
        path: ['lostReason'],
        message: 'Required for lost leads',
      });
    if (value.status !== 'lost' && value.lostReason)
      context.addIssue({
        code: 'custom',
        path: ['lostReason'],
        message: 'Only valid for lost leads',
      });
  });
export const leadIntent = z.strictObject({
  expectedVersion: version,
  purchaseIntent: z.enum(['unknown', 'low', 'medium', 'high']),
});
export const leadAssignment = z.strictObject({
  expectedVersion: version,
  assigneeId: z.uuid().nullable(),
});
export const leadNote = z.strictObject({
  expectedVersion: version,
  note: z.string().trim().min(1).max(4000),
});

export const followUpList = paging.extend({
  customerId: z.uuid().optional(),
  leadId: z.uuid().optional(),
  status: z.enum(['scheduled', 'completed', 'cancelled', 'skipped']).optional(),
  assignedTo: z.union([z.uuid(), z.literal('unassigned')]).optional(),
  dueBefore: z.iso.datetime({ offset: true }).optional(),
});
export const followUpCreate = z.strictObject({
  customerId: z.uuid(),
  leadId: z.uuid().optional(),
  assigneeId: z.uuid().nullable().optional(),
  reason: z.string().trim().min(1).max(1000),
  dueAt: z.iso.datetime({ offset: true }),
});
export const followUpSchedule = z.strictObject({
  expectedVersion: version,
  dueAt: z.iso.datetime({ offset: true }),
});
export const versionInput = z.strictObject({ expectedVersion: version });

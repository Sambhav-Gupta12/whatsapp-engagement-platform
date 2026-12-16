import { z } from 'zod';

export const campaignInput = z.strictObject({
  name: z.string().trim().min(1).max(120),
  segmentId: z.uuid(),
  templateId: z.uuid(),
  parameterMap: z
    .record(
      z.string().regex(/^[1-9][0-9]*$/),
      z.enum([
        'display_name',
        'phone_e164',
        'current_interest',
        'current_requirement',
      ]),
    )
    .default({}),
  relevanceTopic: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[\p{L}\p{N} _-]+$/u)
    .nullable()
    .optional(),
});

export const campaignSchedule = z.strictObject({
  scheduledAt: z.iso.datetime({ offset: true }),
});

export const campaignList = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const campaignId = z.uuid();

const dailyTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const recurringInput = z.strictObject({
  name: z.string().trim().min(1).max(120),
  segmentId: z.uuid(),
  templateId: z.uuid(),
  parameterMap: campaignInput.shape.parameterMap,
  relevanceTopic: campaignInput.shape.relevanceTopic,
  dailyTime,
  timezone: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[A-Za-z_+-]+(?:\/[A-Za-z_+-]+)*$/),
  maxRecipients: z.number().int().min(1).max(5000).default(500),
  startDate: z.iso.date().nullable().optional(),
  endDate: z.iso.date().nullable().optional(),
});
export const recurringUpdate = recurringInput.extend({
  expectedVersion: z.number().int().positive(),
});
export const recurringStatus = z.strictObject({
  expectedVersion: z.number().int().positive(),
});

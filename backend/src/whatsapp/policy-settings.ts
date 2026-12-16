import { z } from 'zod';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const policySettingsInput = z
  .strictObject({
    expectedVersion: z.number().int().positive(),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine((value) => {
        if (value !== 'UTC' && !/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(value))
          return false;
        try {
          new Intl.DateTimeFormat('en', { timeZone: value });
          return true;
        } catch {
          return false;
        }
      }),
    contactDays: z
      .array(z.number().int().min(1).max(7))
      .min(1)
      .max(7)
      .refine((days) => new Set(days).size === days.length),
    contactStart: time,
    contactEnd: time,
    proactiveCooldownHours: z.number().int().min(0).max(720),
    proactiveCustomerDailyCap: z.number().int().min(1).max(100),
    proactiveDailyCap: z.number().int().min(1).max(1000000),
    operationalDailyCap: z.number().int().min(1).max(1000000),
  })
  .refine((value) => value.contactStart < value.contactEnd, {
    path: ['contactEnd'],
    message: 'Contact end must follow start',
  });
export type PolicySettingsInput = z.output<typeof policySettingsInput>;

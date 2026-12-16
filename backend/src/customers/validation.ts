import {
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js/max';
import { z } from 'zod';
import { HttpError } from '../shared/errors.ts';

const name = z.string().trim().min(1).max(160);
const label = z.string().trim().min(1).max(80);
const labels = z
  .array(label)
  .max(30)
  .refine(
    (items) => new Set(items.map((x) => x.toLowerCase())).size === items.length,
  );
const preferences = z.record(
  label,
  z.union([z.string().max(300), z.boolean(), z.number().finite()]),
);
const language = z.enum(['en', 'hi', 'hinglish']).nullable();
const country = z
  .string()
  .length(2)
  .transform((value) => value.toUpperCase() as CountryCode);

export const customerInput = z.strictObject({
  phone: z.string().trim().min(3).max(40),
  defaultCountry: country.optional(),
  displayName: name,
  preferredLanguage: language.default(null),
  isTest: z.boolean().default(false),
  preferences: preferences.default({}),
  interests: labels.default([]),
  tags: labels.default([]),
});

export const customerUpdate = customerInput.extend({
  status: z.enum(['active', 'archived']),
});

export const customerList = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().min(1).max(100).optional(),
  status: z.enum(['active', 'archived']).optional(),
  tag: label.optional(),
  segmentId: z.uuid().optional(),
  interest: label.optional(),
  consent: z.enum(['granted', 'revoked', 'unknown']).optional(),
  sort: z
    .enum(['created_at', 'updated_at', 'name', 'phone'])
    .default('created_at'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

export const consentInput = z.strictObject({
  decision: z.enum(['granted', 'revoked']),
  source: z.enum(['web_form', 'in_person', 'customer_request', 'other']),
  evidenceReference: z.string().trim().min(1).max(300),
  occurredAt: z.iso.datetime({ offset: true }),
});

const contactTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const contactPreferencesInput = z
  .strictObject({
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
      })
      .nullable(),
    days: z
      .array(z.number().int().min(1).max(7))
      .min(1)
      .max(7)
      .refine((items) => new Set(items).size === items.length)
      .nullable(),
    start: contactTime.nullable(),
    end: contactTime.nullable(),
  })
  .refine((value) => (value.start === null) === (value.end === null), {
    path: ['end'],
    message: 'Start and end must both be set or both be null',
  })
  .refine(
    (value) =>
      value.start === null || value.end === null || value.start < value.end,
    {
      path: ['end'],
      message: 'Overnight contact windows are not supported',
    },
  );

export const segmentInput = z.strictObject({
  name: name,
  description: z.string().max(500).nullable().default(null),
  status: z.enum(['active', 'archived']).default('active'),
});

export const segmentIds = z.strictObject({
  segmentIds: z
    .array(z.uuid())
    .max(100)
    .refine((items) => new Set(items).size === items.length),
});

export const importOptions = z.strictObject({
  defaultCountry: country.optional(),
  isTest: z.boolean().default(false),
});

export function normalizePhone(
  phone: string,
  defaultCountry?: CountryCode,
): string {
  const parsed = parsePhoneNumberFromString(phone, {
    defaultCountry,
    extract: false,
  });
  if (!parsed?.isValid()) {
    throw new HttpError(400, 'INVALID_PHONE', 'Phone number is invalid');
  }
  return parsed.number;
}

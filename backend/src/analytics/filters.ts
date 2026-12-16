import { z } from 'zod';
import { HttpError } from '../shared/errors.ts';

const input = z
  .object({
    start: z.string().optional(),
    end: z.string().optional(),
    timezone: z.string().default('Asia/Kolkata'),
    scope: z.enum(['mock', 'live']).default('mock'),
    campaignId: z.uuid().optional(),
    recurringCampaignId: z.uuid().optional(),
    segmentId: z.uuid().optional(),
    grouping: z.enum(['day', 'week']).default('day'),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    sort: z
      .enum(['scheduled_desc', 'accepted_desc', 'response_rate_desc'])
      .default('scheduled_desc'),
  })
  .strict();
export type AnalyticsFilters = {
  start: string;
  end: string;
  timezone: string;
  scope: 'mock' | 'live';
  campaignId?: string;
  recurringCampaignId?: string;
  segmentId?: string;
  grouping: 'day' | 'week';
  page: number;
  pageSize: number;
  sort: 'scheduled_desc' | 'accepted_desc' | 'response_rate_desc';
};
function localDate(now: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
function dateOnly(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  );
}
export function parseAnalyticsFilters(
  query: unknown,
  now = new Date(),
): AnalyticsFilters {
  const parsed = input.safeParse(query);
  if (!parsed.success)
    throw new HttpError(400, 'VALIDATION_ERROR', 'Invalid analytics filters');
  const filters = parsed.data;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: filters.timezone });
  } catch {
    throw new HttpError(
      400,
      'INVALID_TIMEZONE',
      'Invalid IANA reporting timezone',
    );
  }
  const end =
    filters.end ??
    localDate(new Date(now.getTime() + 86400000), filters.timezone);
  const start =
    filters.start ??
    localDate(
      new Date(Date.parse(`${end}T00:00:00Z`) - 7 * 86400000),
      filters.timezone,
    );
  for (const value of [start, end]) {
    if (
      !dateOnly(value) &&
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(
        value,
      )
    )
      throw new HttpError(
        400,
        'INVALID_DATE_RANGE',
        'Invalid date or timestamp',
      );
  }
  const startMs = Date.parse(dateOnly(start) ? `${start}T00:00:00Z` : start);
  const endMs = Date.parse(dateOnly(end) ? `${end}T00:00:00Z` : end);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs))
    throw new HttpError(400, 'INVALID_DATE_RANGE', 'Invalid date or timestamp');
  if (!(endMs > startMs))
    throw new HttpError(400, 'INVALID_DATE_RANGE', 'End must be after start');
  if (endMs - startMs > 90 * 86400000)
    throw new HttpError(
      400,
      'QUERY_RANGE_EXCEEDED',
      'Analytics range cannot exceed 90 days',
    );
  return { ...filters, start, end };
}

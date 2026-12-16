import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { HttpError } from '../shared/errors.ts';
import type { AnalyticsFilters } from './filters.ts';

export type AnalyticsReport = Record<string, unknown>;
export class AnalyticsRepository {
  private readonly db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }
  async report(
    kind: string,
    filters: AnalyticsFilters,
    campaignId?: string,
  ): Promise<AnalyticsReport> {
    const result = await this.db.rpc('analytics_report', {
      p_kind: kind,
      p_start: filters.start,
      p_end: filters.end,
      p_timezone: filters.timezone,
      p_scope: filters.scope,
      p_campaign_id: campaignId ?? filters.campaignId ?? null,
      p_recurring_id: filters.recurringCampaignId ?? null,
      p_segment_id: filters.segmentId ?? null,
      p_grouping: filters.grouping,
      p_page: kind === 'campaign-detail' ? 1 : filters.page,
      p_page_size: filters.pageSize,
      p_sort: filters.sort,
    });
    if (result.error) {
      if (result.error.code === 'P0002')
        throw new HttpError(404, 'NOT_FOUND', 'Campaign not found');
      if (result.error.code === '22023')
        throw new HttpError(
          400,
          'VALIDATION_ERROR',
          'Invalid analytics filters',
        );
      throw new HttpError(
        503,
        'DATABASE_UNAVAILABLE',
        'Analytics data is temporarily unavailable',
      );
    }
    return result.data as AnalyticsReport;
  }
}
export function createAnalyticsRepository(url: string, key: string) {
  return new AnalyticsRepository(
    createClient(url, key, { auth: { persistSession: false } }),
  );
}

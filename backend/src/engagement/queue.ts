import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  FollowUpJob,
  FollowUpQueue,
  PreparedFollowUp,
} from './dispatch.ts';
import { HttpError } from '../shared/errors.ts';

function unwrap<T>(result: { data: T; error: { code?: string } | null }): T {
  if (result.error)
    throw new HttpError(
      503,
      'DATABASE_UNAVAILABLE',
      'Follow-up queue unavailable',
    );
  return result.data;
}
export class PostgresFollowUpQueue implements FollowUpQueue {
  private readonly db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }
  async claim(): Promise<FollowUpJob | null> {
    return unwrap(
      await this.db.rpc('claim_engagement_follow_up_job', {
        p_lease_seconds: 60,
      }),
    );
  }
  async prepare(
    job: FollowUpJob,
    dailyLimit: number,
    cooldownHours: number,
    customerDailyCap: number,
  ): Promise<PreparedFollowUp> {
    return unwrap(
      await this.db.rpc('prepare_engagement_follow_up_with_snapshot', {
        p_job_id: job.job_id,
        p_lease_token: job.lease_token,
        p_daily_limit: dailyLimit,
        p_cooldown_hours: cooldownHours,
        p_customer_daily_cap: customerDailyCap,
      }),
    );
  }
  async finish(
    job: FollowUpJob,
    messageId: string,
    providerId: string | null,
    outcome: string | null,
  ) {
    unwrap(
      await this.db.rpc('finish_engagement_follow_up', {
        p_job_id: job.job_id,
        p_lease_token: job.lease_token,
        p_message_id: messageId,
        p_provider_id: providerId,
        p_outcome: outcome,
      }),
    );
  }
  async fail(job: FollowUpJob, code: string) {
    unwrap(
      await this.db.rpc('fail_engagement_follow_up', {
        p_job_id: job.job_id,
        p_lease_token: job.lease_token,
        p_code: code,
      }),
    );
  }
}
export function createFollowUpQueue(url: string, secretKey: string) {
  return new PostgresFollowUpQueue(
    createClient(url, secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      db: { retry: false },
    }),
  );
}

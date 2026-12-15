import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { HttpError } from '../shared/errors.ts';

export interface EngagementProcessJob {
  job_id: string;
  lease_token: string;
  conversation_id: string;
  customer_id: string;
  source_message_id: string;
}

export type Preparation =
  'process' | 'invalid' | 'already_decided' | 'superseded';

function unwrap<T>(result: { data: T; error: { code?: string } | null }): T {
  if (result.error) {
    if (result.error.code === 'P0002')
      throw new HttpError(409, 'LEASE_LOST', 'Engagement lease lost');
    throw new HttpError(
      503,
      'DATABASE_UNAVAILABLE',
      'Engagement queue unavailable',
    );
  }
  return result.data;
}

export class EngagementProcessQueue {
  private readonly db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }

  async claim(): Promise<EngagementProcessJob | null> {
    return unwrap(
      await this.db.rpc('claim_engagement_process_job', {
        p_lease_seconds: 180,
      }),
    );
  }
  async prepare(job: EngagementProcessJob): Promise<Preparation> {
    return unwrap(
      await this.db.rpc('prepare_engagement_process_job', {
        p_job_id: job.job_id,
        p_lease_token: job.lease_token,
      }),
    );
  }
  async renew(job: EngagementProcessJob): Promise<void> {
    unwrap(
      await this.db.rpc('renew_engagement_process_lease', {
        p_job_id: job.job_id,
        p_lease_token: job.lease_token,
        p_lease_seconds: 180,
      }),
    );
  }
  async complete(job: EngagementProcessJob): Promise<void> {
    unwrap(
      await this.db.rpc('complete_engagement_process_job', {
        p_job_id: job.job_id,
        p_lease_token: job.lease_token,
      }),
    );
  }
  async fail(
    job: EngagementProcessJob,
    code: string,
    permanent: boolean,
  ): Promise<void> {
    unwrap(
      await this.db.rpc('fail_engagement_process_job', {
        p_job_id: job.job_id,
        p_lease_token: job.lease_token,
        p_code: code,
        p_permanent: permanent,
      }),
    );
  }
}

export function createEngagementProcessQueue(url: string, secretKey: string) {
  return new EngagementProcessQueue(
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

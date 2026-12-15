import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { HttpError } from '../shared/errors.ts';
import type { z } from 'zod';
import type { campaignInput, campaignList } from './validation.ts';

function unwrap<T>(result: { data: T; error: { code?: string } | null }): T {
  if (result.error) {
    if (result.error.code === 'P0002')
      throw new HttpError(404, 'NOT_FOUND', 'Campaign not found');
    if (result.error.code === 'P0001')
      throw new HttpError(
        409,
        'CAMPAIGN_POLICY',
        'Campaign operation is not eligible',
      );
    if (result.error.code === '23503')
      throw new HttpError(
        400,
        'INVALID_REFERENCE',
        'Referenced record does not exist',
      );
    throw new HttpError(
      503,
      'DATABASE_UNAVAILABLE',
      'Campaign data is temporarily unavailable',
    );
  }
  return result.data;
}

export interface CampaignJob {
  job_id: string;
  lease_token: string;
  recipient_id: string;
}
export type PreparedSend =
  | {
      action: 'send';
      message_id: string;
      phone_e164: string;
      phone_number_id: string;
      template_name: string;
      template_language: string;
      components: unknown[];
    }
  | { action: 'skipped' | 'deferred' | 'already_reserved'; reason?: string };

export class CampaignRepository {
  private readonly db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }

  async save(
    input: z.output<typeof campaignInput>,
    actor: string,
    id?: string,
  ) {
    return unwrap(
      await this.db.rpc('save_campaign_with_relevance', {
        p_id: id ?? null,
        p_name: input.name,
        p_segment_id: input.segmentId,
        p_template_id: input.templateId,
        p_parameter_map: input.parameterMap,
        p_actor: actor,
        p_relevance_topic: input.relevanceTopic ?? null,
      }),
    ) as string;
  }

  async list(input: z.output<typeof campaignList>) {
    const start = (input.page - 1) * input.pageSize;
    const result = await this.db
      .from('campaigns')
      .select(
        'id,name,status,segment_id,template_id,relevance_topic,scheduled_at,created_at,updated_at',
        { count: 'exact' },
      )
      .order('created_at', { ascending: false })
      .range(start, start + input.pageSize - 1);
    if (result.error) unwrap(result);
    return { items: result.data ?? [], total: result.count ?? 0 };
  }

  async get(id: string) {
    const result = await this.db
      .from('campaigns')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    const data = unwrap(result);
    if (!data) throw new HttpError(404, 'NOT_FOUND', 'Campaign not found');
    return data;
  }

  async recipients(id: string, input: z.output<typeof campaignList>) {
    await this.get(id);
    const start = (input.page - 1) * input.pageSize;
    const result = await this.db
      .from('campaign_recipients')
      .select(
        'id,customer_id,status,outcome_code,created_at,updated_at,messages(id,status,provider_message_id)',
        { count: 'exact' },
      )
      .eq('campaign_id', id)
      .order('created_at', { ascending: true })
      .range(start, start + input.pageSize - 1);
    if (result.error) unwrap(result);
    return { items: result.data ?? [], total: result.count ?? 0 };
  }

  async preview(
    id: string,
    mode: 'mock' | 'live',
    dailyLimit: number,
    cooldownHours: number,
  ) {
    return unwrap(
      await this.db.rpc('preview_campaign_with_restrictions', {
        p_id: id,
        p_mode: mode,
        p_daily_limit: dailyLimit,
        p_cooldown_hours: cooldownHours,
      }),
    );
  }

  async schedule(
    id: string,
    scheduledAt: string,
    phoneNumberId: string,
    businessAccountId: string | null,
    mode: 'mock' | 'live',
  ) {
    return unwrap(
      await this.db.rpc('schedule_campaign', {
        p_id: id,
        p_at: scheduledAt,
        p_phone_number_id: phoneNumberId,
        p_business_account_id: businessAccountId,
        p_mode: mode,
      }),
    ) as number;
  }

  async changeStatus(id: string, action: 'pause' | 'resume' | 'cancel') {
    return unwrap(
      await this.db.rpc('change_campaign_status', {
        p_id: id,
        p_action: action,
      }),
    ) as string;
  }

  async delete(id: string) {
    unwrap(await this.db.rpc('delete_campaign', { p_id: id }));
  }

  async claim(): Promise<CampaignJob | null> {
    return unwrap(
      await this.db.rpc('claim_campaign_job', { p_lease_seconds: 60 }),
    ) as CampaignJob | null;
  }

  async prepare(
    job: CampaignJob,
    dailyLimit: number,
    cooldownHours: number,
  ): Promise<PreparedSend> {
    return unwrap(
      await this.db.rpc('prepare_campaign_send_with_restrictions', {
        p_job_id: job.job_id,
        p_lease_token: job.lease_token,
        p_daily_limit: dailyLimit,
        p_cooldown_hours: cooldownHours,
      }),
    ) as PreparedSend;
  }

  async finish(
    job: CampaignJob,
    messageId: string,
    providerId: string | null,
    outcome: string | null,
  ) {
    unwrap(
      await this.db.rpc('finish_campaign_send', {
        p_job_id: job.job_id,
        p_lease_token: job.lease_token,
        p_message_id: messageId,
        p_provider_id: providerId,
        p_outcome: outcome,
      }),
    );
  }

  async fail(job: CampaignJob, code: string) {
    unwrap(
      await this.db.rpc('fail_campaign_job', {
        p_job_id: job.job_id,
        p_lease_token: job.lease_token,
        p_code: code,
      }),
    );
  }
}

export function createCampaignRepository(url: string, secretKey: string) {
  return new CampaignRepository(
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

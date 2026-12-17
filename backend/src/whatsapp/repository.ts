import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { HttpError } from '../shared/errors.ts';
import { policyReasonDetails } from '../shared/policy-reasons.ts';
import type { WebhookEvent } from './events.ts';
import type { PolicySettingsInput } from './policy-settings.ts';

function unwrap<T>(result: {
  data: T;
  error: { code?: string; message?: string } | null;
}): T {
  if (result.error) {
    if (result.error.code === 'P0002')
      throw new HttpError(404, 'NOT_FOUND', 'Record not found');
    if (result.error.code === 'P0001')
      throw new HttpError(
        409,
        'MESSAGE_POLICY',
        'Message is not eligible for sending',
        policyReasonDetails(result.error.message),
      );
    throw new HttpError(
      503,
      'DATABASE_UNAVAILABLE',
      'WhatsApp data is temporarily unavailable',
    );
  }
  return result.data;
}

export interface ReservedMessage {
  id: string;
  created: boolean;
  phone_e164?: string;
  template_name?: string;
  template_language?: string;
  components?: unknown[];
  body?: string;
}

export class WhatsAppRepository {
  private readonly db: SupabaseClient;

  constructor(db: SupabaseClient) {
    this.db = db;
  }

  async reservedMode(messageId: string): Promise<'mock' | 'live' | null> {
    const result = await this.db
      .from('messages')
      .select('send_mode')
      .eq('id', messageId)
      .single();
    if (result.error) return null;
    const row = result.data;
    return row?.send_mode === 'mock' || row?.send_mode === 'live'
      ? row.send_mode
      : null;
  }

  async reservedIdentity(messageId: string): Promise<{
    phoneNumberId: string | null;
    businessAccountId: string | null;
  } | null> {
    const message = await this.db
      .from('messages')
      .select('conversation_id,template_id,campaign_recipient_id')
      .eq('id', messageId)
      .maybeSingle();
    if (message.error || !message.data) return null;
    const conversation = await this.db
      .from('conversations')
      .select('business_phone_number_id')
      .eq('id', message.data.conversation_id)
      .maybeSingle();
    if (conversation.error || !conversation.data) return null;
    let businessAccountId: string | null = null;
    if (message.data.template_id) {
      const template = await this.db
        .from('whatsapp_templates')
        .select('business_account_id')
        .eq('id', message.data.template_id)
        .maybeSingle();
      if (template.error || !template.data) return null;
      businessAccountId = template.data.business_account_id;
    }
    if (message.data.campaign_recipient_id) {
      const recipient = await this.db
        .from('campaign_recipients')
        .select('campaign_id')
        .eq('id', message.data.campaign_recipient_id)
        .maybeSingle();
      if (recipient.error || !recipient.data) return null;
      const campaign = await this.db
        .from('campaigns')
        .select('phone_number_id,business_account_id')
        .eq('id', recipient.data.campaign_id)
        .maybeSingle();
      if (
        campaign.error ||
        !campaign.data ||
        campaign.data.phone_number_id !==
          conversation.data.business_phone_number_id ||
        campaign.data.business_account_id !== businessAccountId
      )
        return null;
    }
    return {
      phoneNumberId: conversation.data.business_phone_number_id,
      businessAccountId,
    };
  }

  async policySettings() {
    const result = await this.db
      .from('communication_policy_settings')
      .select(
        'default_timezone,default_contact_days,default_contact_start,default_contact_end,proactive_cooldown_hours,proactive_customer_daily_cap,proactive_daily_cap,operational_daily_cap,version,updated_at',
      )
      .eq('singleton', true)
      .single();
    return unwrap(result);
  }

  async updatePolicySettings(input: PolicySettingsInput, actor: string) {
    const result = await this.db.rpc('update_communication_policy_settings', {
      p_actor: actor,
      p_expected_version: input.expectedVersion,
      p_timezone: input.timezone,
      p_days: input.contactDays,
      p_start: input.contactStart,
      p_end: input.contactEnd,
      p_cooldown: input.proactiveCooldownHours,
      p_customer_cap: input.proactiveCustomerDailyCap,
      p_proactive_cap: input.proactiveDailyCap,
      p_operational_cap: input.operationalDailyCap,
    });
    if (result.error?.code === 'P0001')
      throw new HttpError(
        409,
        'VERSION_CONFLICT',
        'Policy settings changed; reload before saving',
      );
    return unwrap(result);
  }

  async enqueue(events: WebhookEvent[]) {
    return unwrap(
      await this.db.rpc('enqueue_whatsapp_events', { p_events: events }),
    ) as number;
  }

  async claim() {
    return unwrap(
      await this.db.rpc('claim_whatsapp_job', { p_lease_seconds: 30 }),
    ) as {
      job_id: string;
      lease_token: string;
      event_id: string;
      event: WebhookEvent;
    } | null;
  }

  async completeJob(jobId: string, leaseToken: string, autoEnabled = false) {
    unwrap(
      await this.db.rpc('complete_whatsapp_job_with_engagement', {
        p_job_id: jobId,
        p_lease_token: leaseToken,
        p_auto_enabled: autoEnabled,
      }),
    );
  }

  async failJob(jobId: string, leaseToken: string, code: string) {
    unwrap(
      await this.db.rpc('fail_whatsapp_job', {
        p_job_id: jobId,
        p_lease_token: leaseToken,
        p_error_code: code,
      }),
    );
  }

  async reserve(input: {
    customerId: string;
    phoneNumberId: string;
    templateId?: string;
    body?: string;
    sendKey: string;
    actor: string;
    mode: 'mock' | 'live';
    fingerprint: string;
    businessAccountId?: string;
    components?: unknown[];
  }): Promise<ReservedMessage> {
    return unwrap(
      await this.db.rpc('reserve_whatsapp_message_with_snapshot', {
        p_customer_id: input.customerId,
        p_phone_number_id: input.phoneNumberId,
        p_template_id: input.templateId ?? null,
        p_body: input.body ?? null,
        p_send_key: input.sendKey,
        p_actor: input.actor,
        p_mode: input.mode,
        p_fingerprint: input.fingerprint,
        p_business_account_id: input.businessAccountId ?? null,
        p_components: input.components ?? [],
      }),
    ) as ReservedMessage;
  }

  async finishSend(
    id: string,
    providerId: string | null,
    failureCode: string | null,
  ) {
    unwrap(
      await this.db.rpc('complete_whatsapp_send', {
        p_message_id: id,
        p_provider_message_id: providerId,
        p_failure_code: failureCode,
      }),
    );
  }

  async unresolved(limit = 50) {
    return unwrap(
      await this.db
        .from('messages')
        .select(
          'id,customer_id,conversation_id,send_key,sender_origin,created_at,outcome_recorded_at,outcome_reason_code',
        )
        .eq('direction', 'outbound')
        .eq('submission_outcome', 'uncertain')
        .order('outcome_recorded_at', { ascending: true })
        .limit(limit),
    );
  }

  async sweepStaleReservations() {
    return unwrap(
      await this.db.rpc('sweep_stale_outbound_reservations'),
    ) as number;
  }

  async operationalStatus(limit: number) {
    return unwrap(
      await this.db.rpc('get_operational_status', { p_limit: limit }),
    );
  }

  async reconcile(input: {
    messageId: string;
    actor: string;
    resolution: 'accepted' | 'rejected';
    providerMessageId?: string;
    evidence: string;
  }) {
    return unwrap(
      await this.db.rpc('reconcile_uncertain_message', {
        p_message_id: input.messageId,
        p_actor: input.actor,
        p_resolution: input.resolution,
        p_provider_message_id: input.providerMessageId ?? null,
        p_evidence: input.evidence,
      }),
    );
  }

  async syncTemplates(
    businessAccountId: string,
    templates: Array<{
      id: string;
      name: string;
      language: string;
      category: string;
      status: string;
      components: unknown[];
    }>,
  ) {
    for (const template of templates) {
      const category = template.category.toLowerCase();
      if (!['marketing', 'utility', 'authentication'].includes(category))
        continue;
      const providerStatus = template.status.toLowerCase();
      const approvalStatus = [
        'pending',
        'approved',
        'rejected',
        'paused',
        'disabled',
      ].includes(providerStatus)
        ? providerStatus
        : 'unknown';
      unwrap(
        await this.db.from('whatsapp_templates').upsert(
          {
            business_account_id: businessAccountId,
            provider_template_id: template.id,
            name: template.name,
            language_code: template.language,
            category,
            approval_status: approvalStatus,
            components: template.components,
            synced_at: new Date().toISOString(),
          },
          { onConflict: 'business_account_id,name,language_code' },
        ),
      );
    }
  }

  async storedTemplates(businessAccountId: string) {
    const result = await this.db
      .from('whatsapp_templates')
      .select(
        'id,name,language_code,category,approval_status,components,synced_at',
      )
      .eq('business_account_id', businessAccountId)
      .order('name', { ascending: true });
    return unwrap(result) ?? [];
  }
}

export function createWhatsAppRepository(url: string, secretKey: string) {
  return new WhatsAppRepository(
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

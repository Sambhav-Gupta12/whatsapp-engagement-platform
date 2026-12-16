import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { HttpError } from '../shared/errors.ts';
import { policyReasonDetails } from '../shared/policy-reasons.ts';
import type { Logger } from '../shared/logger.ts';
import type { z } from 'zod';
import type { conversationListSchema, pagingSchema } from './validation.ts';

const messageHistoryFields =
  'id,conversation_id,customer_id,direction,sender_type,sender_origin,message_type,status,body,staff_user_id,created_at,updated_at,provider_occurred_at,provider_accepted_at,sent_at,delivered_at,read_at,failed_at,failure_code,campaign_recipient_id,follow_up_id,engagement_decision_id,reply_reference_provider_id,reply_to_message_id,inferred_campaign_recipient_id,attribution_method,attribution_evidence,message_snapshots(snapshot_kind,template_id,provider_template_id,template_name,template_language,template_category,template_components,resolved_components,rendered_content,rendering_status,created_at)';

function historyItems(rows: Record<string, unknown>[] | null) {
  return (rows ?? []).map((row) => {
    const snapshot = row.message_snapshots ?? null;
    const record = Array.isArray(snapshot) ? (snapshot[0] ?? null) : snapshot;
    return {
      ...row,
      template_snapshot: row.message_type === 'template' ? record : null,
      rendered_content:
        record && typeof record === 'object'
          ? (record as Record<string, unknown>).rendered_content
          : null,
      rendering_status:
        record && typeof record === 'object'
          ? (record as Record<string, unknown>).rendering_status
          : row.message_type === 'template'
            ? 'unavailable'
            : row.direction === 'outbound'
              ? 'unavailable'
              : null,
    };
  });
}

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
        'STATE_CONFLICT',
        'State or assignment conflict',
        policyReasonDetails(result.error.message),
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
      'Conversation data is temporarily unavailable',
    );
  }
  return result.data;
}

export class ConversationRepository {
  private readonly db: SupabaseClient;
  private readonly log?: Logger;
  constructor(db: SupabaseClient, log?: Logger) {
    this.db = db;
    this.log = log;
  }

  private diagnose(operation: string, error: { code?: string } | null) {
    if (error)
      this.log?.('error', 'conversation.database_error', {
        operation,
        databaseCode: error.code ?? 'unknown',
      });
  }

  async list(input: z.output<typeof conversationListSchema>) {
    const start = (input.page - 1) * input.pageSize;
    let query = this.db
      .from('conversations')
      .select(
        'id,customer_id,business_phone_number_id,status,automation_mode,assigned_to,unread_count,last_message_at,version,created_at,updated_at,customers(display_name,phone_e164)',
        { count: 'exact' },
      );
    if (input.status) query = query.eq('status', input.status);
    if (input.automationMode)
      query = query.eq('automation_mode', input.automationMode);
    if (input.assignedTo === 'unassigned')
      query = query.is('assigned_to', null);
    else if (input.assignedTo)
      query = query.eq('assigned_to', input.assignedTo);
    if (input.customerId) query = query.eq('customer_id', input.customerId);
    if (input.unreadOnly) query = query.gt('unread_count', 0);
    const result = await query
      .order('updated_at', { ascending: false })
      .range(start, start + input.pageSize - 1);
    this.diagnose('list', result.error);
    if (result.error) unwrap(result);
    return { items: result.data ?? [], total: result.count ?? 0 };
  }

  async get(id: string) {
    const result = await this.db
      .from('conversations')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    this.diagnose('get', result.error);
    const data = unwrap(result);
    if (!data) throw new HttpError(404, 'NOT_FOUND', 'Conversation not found');
    return data;
  }

  async messages(id: string, input: z.output<typeof pagingSchema>) {
    await this.get(id);
    const start = (input.page - 1) * input.pageSize;
    const result = await this.db
      .from('messages')
      .select(messageHistoryFields, { count: 'exact' })
      .eq('conversation_id', id)
      .order('created_at', { ascending: false })
      .range(start, start + input.pageSize - 1);
    this.diagnose('messages', result.error);
    if (result.error) unwrap(result);
    return { items: historyItems(result.data), total: result.count ?? 0 };
  }

  async customerMessages(
    customerId: string,
    input: z.output<typeof pagingSchema>,
  ) {
    const start = (input.page - 1) * input.pageSize;
    const result = await this.db
      .from('messages')
      .select(messageHistoryFields, { count: 'exact' })
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false })
      .range(start, start + input.pageSize - 1);
    this.diagnose('customerMessages', result.error);
    if (result.error) unwrap(result);
    return { items: historyItems(result.data), total: result.count ?? 0 };
  }

  async change(input: {
    id: string;
    actor: string;
    expectedVersion: number;
    action: string;
    value?: string | null;
    reason?: string;
    summary?: string;
  }) {
    return unwrap(
      await this.db.rpc('change_conversation', {
        p_id: input.id,
        p_actor: input.actor,
        p_expected_version: input.expectedVersion,
        p_action: input.action,
        p_value: input.value ?? null,
        p_reason: input.reason ?? null,
        p_summary: input.summary ?? null,
      }),
    );
  }

  async reserveReply(input: {
    id: string;
    actor: string;
    body: string;
    sendKey: string;
    mode: 'mock' | 'live';
    fingerprint: string;
    phoneNumberId: string;
  }) {
    return unwrap(
      await this.db.rpc('reserve_conversation_reply_with_snapshot', {
        p_conversation_id: input.id,
        p_actor: input.actor,
        p_body: input.body,
        p_send_key: input.sendKey,
        p_mode: input.mode,
        p_fingerprint: input.fingerprint,
        p_phone_number_id: input.phoneNumberId,
      }),
    ) as {
      id: string;
      created: boolean;
      phone_e164?: string;
      phone_number_id: string;
    };
  }

  async uncertainReply(messageId: string) {
    unwrap(
      await this.db.rpc('record_uncertain_reply', { p_message_id: messageId }),
    );
  }
}

export function createConversationRepository(
  url: string,
  secretKey: string,
  log?: Logger,
) {
  return new ConversationRepository(
    createClient(url, secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      db: { retry: false },
    }),
    log,
  );
}

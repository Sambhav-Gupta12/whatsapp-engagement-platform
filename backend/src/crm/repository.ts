import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { HttpError } from '../shared/errors.ts';
import type { z } from 'zod';
import type {
  followUpCreate,
  followUpList,
  leadCreate,
  leadList,
  paging,
} from './validation.ts';

function unwrap<T>(result: { data: T; error: { code?: string } | null }): T {
  if (result.error) {
    if (result.error.code === 'P0002')
      throw new HttpError(404, 'NOT_FOUND', 'Record not found');
    if (result.error.code === 'P0001')
      throw new HttpError(
        409,
        'STATE_CONFLICT',
        'State or assignment conflict',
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
      'CRM data is temporarily unavailable',
    );
  }
  return result.data;
}

export class CrmRepository {
  private readonly db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }

  async leads(input: z.output<typeof leadList>) {
    const start = (input.page - 1) * input.pageSize;
    let query = this.db
      .from('leads')
      .select(
        'id,customer_id,campaign_recipient_id,assigned_to,status,purchase_intent,converted_at,lost_at,lost_reason,version,created_at,updated_at',
        { count: 'exact' },
      );
    if (input.customerId) query = query.eq('customer_id', input.customerId);
    if (input.status) query = query.eq('status', input.status);
    if (input.intent) query = query.eq('purchase_intent', input.intent);
    if (input.assignedTo === 'unassigned')
      query = query.is('assigned_to', null);
    else if (input.assignedTo)
      query = query.eq('assigned_to', input.assignedTo);
    const result = await query
      .order('updated_at', { ascending: false })
      .range(start, start + input.pageSize - 1);
    if (result.error) unwrap(result);
    return { items: result.data ?? [], total: result.count ?? 0 };
  }

  async lead(id: string) {
    const result = await this.db
      .from('leads')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    const data = unwrap(result);
    if (!data) throw new HttpError(404, 'NOT_FOUND', 'Lead not found');
    return data;
  }

  async leadActivities(id: string, input: z.output<typeof paging>) {
    await this.lead(id);
    const start = (input.page - 1) * input.pageSize;
    const result = await this.db
      .from('lead_activities')
      .select('id,actor_id,activity_type,notes,details,occurred_at', {
        count: 'exact',
      })
      .eq('lead_id', id)
      .order('occurred_at', { ascending: false })
      .range(start, start + input.pageSize - 1);
    if (result.error) unwrap(result);
    return { items: result.data ?? [], total: result.count ?? 0 };
  }

  async createLead(
    input: z.output<typeof leadCreate>,
    actor: string,
    assigneeId: string | null,
  ) {
    return unwrap(
      await this.db.rpc('create_lead', {
        p_customer_id: input.customerId,
        p_campaign_recipient_id: input.campaignRecipientId ?? null,
        p_assignee: assigneeId,
        p_intent: input.purchaseIntent,
        p_actor: actor,
      }),
    );
  }
  async attributeLead(input: {
    leadId: string;
    sourceMessageId: string;
    engagementDecisionId?: string | null;
    campaignRecipientId?: string | null;
    method: 'explicit_reply' | 'recent_submitted' | 'engagement_decision';
  }) {
    unwrap(
      await this.db.rpc('attribute_existing_lead', {
        p_lead_id: input.leadId,
        p_source_message_id: input.sourceMessageId,
        p_decision_id: input.engagementDecisionId ?? null,
        p_campaign_recipient_id: input.campaignRecipientId ?? null,
        p_method: input.method,
      }),
    );
  }
  async changeLead(input: {
    id: string;
    actor: string;
    expectedVersion: number;
    action: string;
    value?: string | null;
    note?: string;
  }) {
    return unwrap(
      await this.db.rpc('change_lead', {
        p_id: input.id,
        p_actor: input.actor,
        p_expected_version: input.expectedVersion,
        p_action: input.action,
        p_value: input.value ?? null,
        p_note: input.note ?? null,
      }),
    );
  }

  async followUps(input: z.output<typeof followUpList>) {
    const start = (input.page - 1) * input.pageSize;
    let query = this.db
      .from('follow_ups')
      .select(
        'id,customer_id,lead_id,assigned_to,status,reason,due_at,finished_at,version,created_at,updated_at',
        { count: 'exact' },
      );
    if (input.customerId) query = query.eq('customer_id', input.customerId);
    if (input.leadId) query = query.eq('lead_id', input.leadId);
    if (input.status) query = query.eq('status', input.status);
    if (input.assignedTo === 'unassigned')
      query = query.is('assigned_to', null);
    else if (input.assignedTo)
      query = query.eq('assigned_to', input.assignedTo);
    if (input.dueBefore) query = query.lte('due_at', input.dueBefore);
    const result = await query
      .order('due_at', { ascending: true })
      .range(start, start + input.pageSize - 1);
    if (result.error) unwrap(result);
    return { items: result.data ?? [], total: result.count ?? 0 };
  }
  async createFollowUp(
    input: z.output<typeof followUpCreate>,
    actor: string,
    assigneeId: string | null,
  ) {
    return unwrap(
      await this.db.rpc('create_follow_up', {
        p_customer_id: input.customerId,
        p_lead_id: input.leadId ?? null,
        p_assignee: assigneeId,
        p_reason: input.reason,
        p_due_at: input.dueAt,
        p_actor: actor,
      }),
    );
  }
  async changeFollowUp(input: {
    id: string;
    actor: string;
    expectedVersion: number;
    action: string;
    dueAt?: string;
  }) {
    return unwrap(
      await this.db.rpc('change_follow_up', {
        p_id: input.id,
        p_actor: input.actor,
        p_expected_version: input.expectedVersion,
        p_action: input.action,
        p_due_at: input.dueAt ?? null,
      }),
    );
  }
}

export function createCrmRepository(url: string, secretKey: string) {
  return new CrmRepository(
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

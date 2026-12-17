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

  async staff(search: string | undefined, page: number, pageSize: number) {
    const start = (page - 1) * pageSize;
    let query = this.db
      .from('staff_profiles')
      .select('user_id,display_name,role', { count: 'exact' })
      .eq('status', 'active');
    if (search)
      query = query.ilike(
        'display_name',
        `%${search.replace(/[%_\\]/g, '\\$&')}%`,
      );
    const result = await query
      .order('display_name')
      .range(start, start + pageSize - 1);
    if (result.error) unwrap(result);
    return {
      items: result.data ?? [],
      total: result.count ?? 0,
      page,
      pageSize,
    };
  }

  private async withNames<
    T extends { customer_id: string; assigned_to: string | null },
  >(items: T[]) {
    const customerIds = [...new Set(items.map((item) => item.customer_id))];
    const staffIds = [
      ...new Set(
        items
          .map((item) => item.assigned_to)
          .filter((id): id is string => !!id),
      ),
    ];
    const [customers, staff] = await Promise.all([
      customerIds.length
        ? this.db
            .from('customers')
            .select('id,display_name')
            .in('id', customerIds)
        : Promise.resolve({ data: [], error: null }),
      staffIds.length
        ? this.db
            .from('staff_profiles')
            .select('user_id,display_name')
            .in('user_id', staffIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (customers.error) unwrap(customers);
    if (staff.error) unwrap(staff);
    const customerNames = new Map(
      (customers.data ?? []).map((item) => [item.id, item.display_name]),
    );
    const staffNames = new Map(
      (staff.data ?? []).map((item) => [item.user_id, item.display_name]),
    );
    return items.map((item) => ({
      ...item,
      customer_name: customerNames.get(item.customer_id) ?? null,
      assigned_name: item.assigned_to
        ? (staffNames.get(item.assigned_to) ?? null)
        : null,
    }));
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
    return {
      items: await this.withNames(result.data ?? []),
      total: result.count ?? 0,
    };
  }

  async lead(id: string) {
    const result = await this.db
      .from('leads')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    const data = unwrap(result);
    if (!data) throw new HttpError(404, 'NOT_FOUND', 'Lead not found');
    return (await this.withNames([data]))[0];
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

  async leadEvidence(id: string) {
    const lead = await this.lead(id);
    const activities = await this.db
      .from('lead_activities')
      .select('id,actor_id,activity_type,notes,details,occurred_at')
      .eq('lead_id', id)
      .order('occurred_at', { ascending: false })
      .limit(100);
    if (activities.error) unwrap(activities);
    const sourceIds = [
      ...new Set(
        [
          lead.source_message_id,
          ...(activities.data ?? []).map(
            (item) =>
              (item.details as Record<string, unknown> | null)
                ?.source_message_id,
          ),
        ].filter((value): value is string => typeof value === 'string'),
      ),
    ];
    const decisionIds = [
      ...new Set(
        [
          lead.engagement_decision_id,
          ...(activities.data ?? []).map(
            (item) =>
              (item.details as Record<string, unknown> | null)
                ?.engagement_decision_id,
          ),
        ].filter((value): value is string => typeof value === 'string'),
      ),
    ];
    const [messages, decisions] = await Promise.all([
      sourceIds.length
        ? this.db
            .from('messages')
            .select('id,conversation_id,body,created_at')
            .eq('customer_id', lead.customer_id)
            .in('id', sourceIds)
        : Promise.resolve({ data: [], error: null }),
      decisionIds.length
        ? this.db
            .from('engagement_decisions')
            .select(
              'id,source_message_id,action,reason_codes,status,created_at',
            )
            .eq('customer_id', lead.customer_id)
            .in('id', decisionIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (messages.error) unwrap(messages);
    if (decisions.error) unwrap(decisions);
    return {
      activities: activities.data ?? [],
      sources: messages.data ?? [],
      decisions: decisions.data ?? [],
    };
  }

  async followUpExecution(id: string) {
    const followUp = await this.db
      .from('follow_ups')
      .select('id,customer_id,status')
      .eq('id', id)
      .maybeSingle();
    if (followUp.error) unwrap(followUp);
    if (!followUp.data)
      throw new HttpError(404, 'NOT_FOUND', 'Follow-up not found');
    const [jobs, messages] = await Promise.all([
      this.db
        .from('jobs')
        .select(
          'id,status,attempts,run_at,finished_at,last_error_code,updated_at',
        )
        .eq('follow_up_id', id)
        .order('created_at', { ascending: false })
        .limit(10),
      this.db
        .from('messages')
        .select(
          'id,conversation_id,status,submission_outcome,provider_accepted_at,sent_at,delivered_at,read_at,failed_at,failure_code',
        )
        .eq('follow_up_id', id)
        .eq('customer_id', followUp.data.customer_id)
        .order('created_at', { ascending: false })
        .limit(10),
    ]);
    if (jobs.error) unwrap(jobs);
    if (messages.error) unwrap(messages);
    return { jobs: jobs.data ?? [], messages: messages.data ?? [] };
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
    return {
      items: await this.withNames(result.data ?? []),
      total: result.count ?? 0,
    };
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

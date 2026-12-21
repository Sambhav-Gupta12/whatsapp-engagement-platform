import { createHash } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { HttpError } from '../shared/errors.ts';
import type { Logger } from '../shared/logger.ts';

const conversation = z.object({
  id: z.uuid(),
  customer_id: z.uuid(),
  business_phone_number_id: z.string(),
  automation_mode: z.enum(['auto', 'human']),
  status: z.enum(['open', 'closed']),
  version: z.number(),
});
const customer = z.object({
  id: z.uuid(),
  status: z.enum(['active', 'archived']),
  is_test: z.boolean(),
  preferred_language: z.string().nullable(),
});
const message = z.object({
  id: z.uuid(),
  body: z.string().nullable(),
  created_at: z.string(),
  message_type: z.string(),
});
const memory = z.object({
  id: z.uuid(),
  kind: z.string(),
  memory_key: z.string(),
  value: z.unknown(),
  source_message_id: z.uuid().nullable(),
  observed_at: z.string(),
  source: z.object({
    conversation_id: z.uuid(), customer_id: z.uuid(),
    direction: z.literal('inbound'), body: z.string().nullable(),
  }).optional(),
  subject: z.string().nullable().optional(),
  polarity: z.enum(['positive', 'negative', 'neutral']).nullable().optional(),
  expires_at: z.string().nullable().optional(),
});
export type EngagementMemory = z.output<typeof memory>;
export interface EngagementSnapshot {
  conversationId: string;
  customerId: string;
  phoneNumberId: string;
  version: number;
  automationMode: 'auto' | 'human';
  conversationStatus: 'open' | 'closed';
  customerStatus: 'active' | 'archived';
  isTest: boolean;
  consent: 'granted' | 'revoked' | null;
  latest: {
    id: string;
    body: string;
    createdAt: string;
    messageType: string;
  } | null;
  recentOutboundCount: number;
  recentMessages?: Array<{
    direction: 'inbound' | 'outbound';
    body: string;
    createdAt: string;
  }>;
  openComplaint: boolean;
  interests: string[];
  memories: EngagementMemory[];
  marketingRestricted?: boolean;
  timezone: string;
}

export interface EngagementJobExecution {
  jobId: string;
  leaseToken: string;
  sourceMessageId: string;
  signal?: AbortSignal;
}

function unwrap<T>(result: { data: T; error: { code?: string } | null }): T {
  if (result.error) {
    if (result.error.code === 'P0002')
      throw new HttpError(404, 'NOT_FOUND', 'Record not found');
    if (result.error.code === 'P0001' || result.error.code === '23505')
      throw new HttpError(409, 'STATE_CONFLICT', 'Engagement state changed');
    throw new HttpError(
      503,
      'DATABASE_UNAVAILABLE',
      'Engagement data is temporarily unavailable',
    );
  }
  return result.data;
}
function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success)
    throw new HttpError(503, 'DATA_INVALID', 'Engagement data is invalid');
  return result.data;
}

export class EngagementRepository {
  private readonly db: SupabaseClient;
  private readonly log?: Logger;
  constructor(db: SupabaseClient, log?: Logger) {
    this.db = db;
    this.log = log;
  }

  async snapshot(id: string): Promise<EngagementSnapshot> {
    const c = parse(
      conversation,
      unwrap(
        await this.db
          .from('conversations')
          .select(
            'id,customer_id,business_phone_number_id,automation_mode,status,version',
          )
          .eq('id', id)
          .single(),
      ),
    );
    const [
      customerResult,
      latestResult,
      consentResult,
      outboundResult,
      complaintResult,
      preferenceResult,
      memoryResult,
      marketingResult,
      historyResult,
    ] = await Promise.all([
      this.db
        .from('customers')
        .select('id,status,is_test,preferred_language')
        .eq('id', c.customer_id)
        .single(),
      this.db
        .from('messages')
        .select('id,body,created_at,message_type')
        .eq('conversation_id', id)
        .eq('direction', 'inbound')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle(),
      this.db
        .from('communication_consent_events')
        .select('decision')
        .eq('customer_id', c.customer_id)
        .eq('channel', 'whatsapp')
        .lte('occurred_at', new Date().toISOString())
        .order('occurred_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle(),
      this.db
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('customer_id', c.customer_id)
        .eq('direction', 'outbound')
        .gte('created_at', new Date(Date.now() - 24 * 3600_000).toISOString()),
      this.db
        .from('conversation_handoffs')
        .select('reason')
        .eq('conversation_id', id)
        .is('closed_at', null)
        .limit(1)
        .maybeSingle(),
      this.db
        .from('customer_preferences')
        .select('interests,contact_timezone')
        .eq('customer_id', c.customer_id)
        .maybeSingle(),
      this.db
        .from('customer_memories')
        .select(
          'id,kind,memory_key,value,source_message_id,observed_at,subject,polarity,expires_at,source:messages!inner(conversation_id,customer_id,direction,body)',
        )
        .eq('customer_id', c.customer_id)
        .eq('source.conversation_id', id)
        .eq('source.customer_id', c.customer_id)
        .eq('source.direction', 'inbound')
        .eq('status', 'active')
        .not('subject', 'is', null)
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
        .order('observed_at', { ascending: false })
        .limit(30),
      this.db
        .from('customer_marketing_restrictions')
        .select('id')
        .eq('customer_id', c.customer_id)
        .eq('status', 'active')
        .limit(1),
      this.db
        .from('messages')
        .select('direction,body,created_at,status,submission_outcome')
        .eq('conversation_id', id)
        .order('created_at', { ascending: false })
        .limit(16),
    ]);
    const person = parse(customer, unwrap(customerResult));
    const latestRaw = unwrap(latestResult);
    const latest = latestRaw ? parse(message, latestRaw) : null;
    const consent = unwrap(consentResult);
    unwrap(outboundResult);
    const complaint = unwrap(complaintResult);
    const preference = unwrap(preferenceResult);
    const settings = unwrap(
      await this.db
        .from('communication_policy_settings')
        .select('default_timezone')
        .eq('singleton', true)
        .single(),
    );
    const memories = parse(memory.array(), unwrap(memoryResult));
    const marketingRestrictions = unwrap(marketingResult);
    const history = parse(
      z
        .object({
          direction: z.enum(['inbound', 'outbound']),
          body: z.string().nullable(),
          created_at: z.string(),
          status: z.string(),
          submission_outcome: z.string().nullable(),
        })
        .array(),
      unwrap(historyResult),
    );
    return {
      conversationId: c.id,
      customerId: c.customer_id,
      phoneNumberId: c.business_phone_number_id,
      version: c.version,
      automationMode: c.automation_mode,
      conversationStatus: c.status,
      customerStatus: person.status,
      isTest: person.is_test,
      timezone:
        preference?.contact_timezone ??
        settings?.default_timezone ??
        'Asia/Kolkata',
      consent: parse(
        z.enum(['granted', 'revoked']).nullable(),
        consent?.decision ?? null,
      ),
      latest: latest
        ? {
            id: latest.id,
            body: latest.body ?? '',
            createdAt: latest.created_at,
            messageType: latest.message_type,
          }
        : null,
      recentOutboundCount: outboundResult.count ?? 0,
      recentMessages: history
        .filter(
          (row) =>
            row.body?.trim() &&
            (row.direction === 'inbound' ||
              (row.status !== 'failed' &&
                (row.submission_outcome === 'accepted' ||
                  (row.submission_outcome == null &&
                    ['sent', 'delivered', 'read'].includes(row.status))))),
        )
        .map((row) => ({
          direction: row.direction,
          body: row.body!,
          createdAt: row.created_at,
        })),
      openComplaint: complaint?.reason === 'COMPLAINT',
      interests: parse(z.string().array(), preference?.interests ?? []),
      memories,
      marketingRestricted: (marketingRestrictions?.length ?? 0) > 0,
    };
  }

  async saveMemory(input: {
    customerId: string;
    kind: string;
    value: string;
    sourceMessageId: string;
    evidenceMessageIds?: string[];
    observedAt: string;
    subject?: string;
    polarity?: 'positive' | 'negative' | 'neutral';
  }) {
    const normalizedSubject = input.subject?.trim().toLowerCase();
    const subject =
      input.kind === 'budget' &&
      (!normalizedSubject ||
        /^(monthly|monthly budget|per month|मासिक|mahina|mahine)$/.test(
          normalizedSubject,
        ))
        ? 'monthly'
        : input.kind === 'preference' &&
            normalizedSubject &&
            /^(language|preferred language|भाषा|zubaan|zuban)$/.test(
              normalizedSubject,
            )
          ? 'language'
          : input.kind === 'follow_up_time'
            ? 'contact'
            : normalizedSubject;
    const hash = createHash('sha256')
      .update(`${subject ?? ''}:${input.value.toLowerCase().trim()}`)
      .digest('hex')
      .slice(0, 20);
    const key = `${input.sourceMessageId}:${hash}:${input.polarity ?? ''}`;
    if (subject && input.polarity) {
      const row = parse(
        z.uuid(),
        unwrap(
          await this.db.rpc('resolve_customer_memory', {
            p_customer_id: input.customerId,
            p_source_message_id: input.sourceMessageId,
            p_kind: input.kind,
            p_subject: subject,
            p_value: input.value,
            p_polarity: input.polarity,
            p_memory_key: key,
          }),
        ),
      );
      return row;
    }
    let result = await this.db
      .from('customer_memories')
      .insert({
        customer_id: input.customerId,
        source_message_id: input.sourceMessageId,
        kind: input.kind,
        memory_key: key,
        value: input.value,
        status: 'resolved',
        observed_at: input.observedAt,
      })
      .select('id')
      .single();
    if (result.error?.code === '23505')
      result = await this.db
        .from('customer_memories')
        .select('id')
        .eq('customer_id', input.customerId)
        .eq('kind', input.kind)
        .eq('memory_key', key)
        .single();
    const row = parse(z.object({ id: z.uuid() }), unwrap(result));
    for (const id of new Set(
      input.evidenceMessageIds ?? [input.sourceMessageId],
    )) {
      const source = await this.db
        .from('customer_memory_sources')
        .upsert(
          { memory_id: row.id, customer_id: input.customerId, message_id: id },
          { onConflict: 'memory_id,message_id' },
        );
      unwrap(source);
    }
    return row.id;
  }

  async apply(input: {
    conversationId: string;
    sourceMessageId: string;
    expectedVersion: number;
    action: 'reply' | 'clarify' | 'follow_up' | 'handoff' | 'none';
    reasonCodes: string[];
    proposedText?: string;
    requestedAt?: string;
    templateId?: string;
    mode: 'mock' | 'live';
    businessAccountId?: string;
    execution?: EngagementJobExecution;
    autoEnabled?: boolean;
    autoCategory?: string;
    citations?: Array<{ id: string; version: number }>;
    purchaseInterest?: boolean;
  }) {
    return unwrap(
      await this.db.rpc(
        input.execution
          ? 'apply_engagement_decision_for_job_with_automation'
          : 'apply_engagement_decision',
        {
          ...(input.execution
            ? {
                p_job_id: input.execution.jobId,
                p_lease_token: input.execution.leaseToken,
                p_auto_enabled: input.autoEnabled ?? false,
                p_auto_category: input.autoCategory ?? null,
                p_citations: input.citations ?? [],
                p_purchase_interest: input.purchaseInterest ?? false,
              }
            : {}),
          p_conversation_id: input.conversationId,
          p_source_message_id: input.sourceMessageId,
          p_expected_version: input.expectedVersion,
          p_action: input.action,
          p_reason_codes: input.reasonCodes,
          p_proposed_text: input.proposedText ?? null,
          p_requested_at: input.requestedAt ?? null,
          p_template_id: input.templateId ?? null,
          p_mode: input.mode,
          p_business_account_id: input.businessAccountId ?? null,
        },
      ),
    );
  }

  async leadForDecision(decisionId: string): Promise<string | null> {
    const result = unwrap(
      await this.db
        .from('leads')
        .select('id')
        .eq('engagement_decision_id', decisionId)
        .maybeSingle(),
    );
    return result?.id ?? null;
  }

  async leadOutcomeForDecision(
    decisionId: string,
    customerId: string,
  ): Promise<
    'created' | 'reused' | 'skipped_terminal' | 'skipped_database_guard'
  > {
    const activities =
      unwrap(
        await this.db
          .from('lead_activities')
          .select('lead_id')
          .eq('activity_type', 'system_evidence')
          .eq('details->>engagement_decision_id', decisionId)
          .limit(1),
      ) ?? [];
    const leads =
      unwrap(
        await this.db
          .from('leads')
          .select('id,status,engagement_decision_id')
          .eq('customer_id', customerId),
      ) ?? [];
    const linked = leads.find((lead) => lead.id === activities[0]?.lead_id);
    if (linked)
      return linked.engagement_decision_id === decisionId
        ? 'created'
        : 'reused';
    if (
      leads.some(
        (lead) => lead.status === 'converted' || lead.status === 'lost',
      )
    )
      return 'skipped_terminal';
    return 'skipped_database_guard';
  }

  async qualifyLead(input: {
    leadId: string;
    sourceMessageId: string;
    intent: string;
    status: string;
    evidenceMessageIds: string[];
  }) {
    return unwrap(
      await this.db.rpc('apply_automated_lead_qualification', {
        p_lead_id: input.leadId,
        p_source_message_id: input.sourceMessageId,
        p_intent: input.intent,
        p_status: input.status,
        p_evidence_ids: input.evidenceMessageIds,
      }),
    );
  }

  async decisions(conversationId: string) {
    const result = await this.db
        .from('engagement_decisions')
        .select(
          'id,source_message_id,action,reason_codes,status,requested_at,follow_up_id,handoff_id,created_at',
        )
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(50);
    if (result.error) {
      const code = result.error.code;
      this.log?.('error', 'engagement.database_error', {
        operation: 'decisions',
        databaseCode: code && /^[A-Z0-9_]{1,20}$/i.test(code) ? code : 'unknown',
      });
    }
    return unwrap(result);
  }
  async memories(customerId: string) {
    return unwrap(
      await this.db
        .from('customer_memories')
        .select(
          'id,kind,value,status,subject,polarity,superseded_by,observed_at,expires_at,source_message_id,customer_memory_sources(message_id)',
        )
        .eq('customer_id', customerId)
        .order('observed_at', { ascending: false })
        .limit(100),
    );
  }
}

export function createEngagementRepository(url: string, secretKey: string, log?: Logger) {
  return new EngagementRepository(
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

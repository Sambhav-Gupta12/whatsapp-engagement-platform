import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { HttpError } from '../shared/errors.ts';
import { languageSchema } from '../knowledge/validation.ts';
import { HISTORY_FETCH_LIMIT, selectHistory } from './context-builder.ts';

const messageRow = z.object({
  id: z.uuid(),
  direction: z.enum(['inbound', 'outbound']),
  body: z.string().nullable(),
  created_at: z.string(),
  sender_type: z.enum(['customer', 'agent', 'ai', 'system']),
  sender_origin: z.string().nullable(),
  status: z.string(),
  submission_outcome: z.string().nullable(),
});
const conversationRow = z.object({
  id: z.uuid(),
  customer_id: z.uuid(),
  automation_mode: z.enum(['auto', 'human']),
  customers: z.object({ preferred_language: languageSchema.nullable() }),
});
const leadRow = z.object({
  id: z.uuid(),
  customer_id: z.uuid(),
  status: z.enum(['new', 'contacted', 'qualified', 'converted', 'lost']),
  purchase_intent: z.enum(['unknown', 'low', 'medium', 'high']),
  customers: z.object({ preferred_language: languageSchema.nullable() }),
});
export interface ContextMessage {
  id: string;
  direction: 'inbound' | 'outbound';
  body: string;
  createdAt: string;
  senderType?: string;
  senderOrigin?: string | null;
  status?: string;
  submissionOutcome?: string | null;
}
export interface ConversationAiContext {
  id: string;
  customerId: string;
  automationMode: 'auto' | 'human';
  preferredLanguage: z.output<typeof languageSchema> | null;
  messages: ContextMessage[];
}
export interface LeadAiContext {
  id: string;
  customerId: string;
  status: z.output<typeof leadRow>['status'];
  purchaseIntent: z.output<typeof leadRow>['purchase_intent'];
  preferredLanguage: z.output<typeof languageSchema> | null;
  messages: ContextMessage[];
}

function dataOrThrow<T>(result: { data: T; error: unknown }): T {
  if (result.error)
    throw new HttpError(
      503,
      'DATABASE_UNAVAILABLE',
      'AI context is temporarily unavailable',
    );
  return result.data;
}

export class AiContextRepository {
  private readonly db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }

  private async messages(field: 'conversation_id' | 'customer_id', id: string) {
    const columns =
      'id,direction,body,created_at,sender_type,sender_origin,status,submission_outcome';
    const rows = dataOrThrow(
      await this.db
        .from('messages')
        .select(columns)
        .eq(field, id)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(HISTORY_FETCH_LIMIT),
    );
    const parsed = messageRow.array().safeParse(rows);
    if (!parsed.success)
      throw new HttpError(503, 'CONTEXT_INVALID', 'AI context is invalid');
    const latestRaw = dataOrThrow(
      await this.db
        .from('messages')
        .select(columns)
        .eq(field, id)
        .eq('direction', 'inbound')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle(),
    );
    const latest = latestRaw ? messageRow.safeParse(latestRaw) : null;
    if (latest && !latest.success)
      throw new HttpError(503, 'CONTEXT_INVALID', 'AI context is invalid');
    const all = latest?.success ? [...parsed.data, latest.data] : parsed.data;
    return selectHistory(
      all.map((row) => ({
        id: row.id,
        direction: row.direction,
        body: row.body ?? '',
        createdAt: row.created_at,
        senderType: row.sender_type,
        senderOrigin: row.sender_origin,
        status: row.status,
        submissionOutcome: row.submission_outcome,
      })),
      latest?.success ? latest.data.id : undefined,
    );
  }

  async conversation(id: string): Promise<ConversationAiContext> {
    const raw = dataOrThrow(
      await this.db
        .from('conversations')
        .select('id,customer_id,automation_mode,customers(preferred_language)')
        .eq('id', id)
        .maybeSingle(),
    );
    if (!raw) throw new HttpError(404, 'NOT_FOUND', 'Conversation not found');
    const parsed = conversationRow.safeParse(raw);
    if (!parsed.success)
      throw new HttpError(503, 'CONTEXT_INVALID', 'AI context is invalid');
    return {
      id: parsed.data.id,
      customerId: parsed.data.customer_id,
      automationMode: parsed.data.automation_mode,
      preferredLanguage: parsed.data.customers.preferred_language,
      messages: await this.messages('conversation_id', id),
    };
  }

  async lead(id: string): Promise<LeadAiContext> {
    const raw = dataOrThrow(
      await this.db
        .from('leads')
        .select(
          'id,customer_id,status,purchase_intent,customers(preferred_language)',
        )
        .eq('id', id)
        .maybeSingle(),
    );
    if (!raw) throw new HttpError(404, 'NOT_FOUND', 'Lead not found');
    const parsed = leadRow.safeParse(raw);
    if (!parsed.success)
      throw new HttpError(503, 'CONTEXT_INVALID', 'AI context is invalid');
    return {
      id: parsed.data.id,
      customerId: parsed.data.customer_id,
      status: parsed.data.status,
      purchaseIntent: parsed.data.purchase_intent,
      preferredLanguage: parsed.data.customers.preferred_language,
      messages: await this.messages('customer_id', parsed.data.customer_id),
    };
  }
}

export function createAiContextRepository(url: string, secretKey: string) {
  return new AiContextRepository(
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

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { HttpError } from '../shared/errors.ts';
import { languageSchema } from '../knowledge/validation.ts';

const messageRow = z.object({
  id: z.uuid(),
  direction: z.enum(['inbound', 'outbound']),
  body: z.string().nullable(),
  created_at: z.string(),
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
    const rows = dataOrThrow(
      await this.db
        .from('messages')
        .select('id,direction,body,created_at')
        .eq(field, id)
        .order('created_at', { ascending: false })
        .limit(20),
    );
    const parsed = messageRow.array().safeParse(rows);
    if (!parsed.success)
      throw new HttpError(503, 'CONTEXT_INVALID', 'AI context is invalid');
    return parsed.data
      .filter((row) => row.body && row.body.trim())
      .reverse()
      .map((row) => ({
        id: row.id,
        direction: row.direction,
        body: row.body!.slice(0, 1500),
        createdAt: row.created_at,
      }));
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

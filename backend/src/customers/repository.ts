import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { HttpError } from '../shared/errors.ts';
import type { z } from 'zod';
import type {
  customerList,
  customerUpdate,
  consentInput,
  contactPreferencesInput,
  segmentInput,
} from './validation.ts';

export type CustomerRecord = z.output<typeof customerUpdate> & {
  id: string;
  phoneE164: string;
};

function databaseError(error: { code?: string; message?: string }): never {
  if (error.code === '23505')
    throw new HttpError(
      409,
      'DUPLICATE',
      'A record with this value already exists',
    );
  if (error.code === '23503')
    throw new HttpError(
      400,
      'INVALID_REFERENCE',
      'Referenced record does not exist',
    );
  if (error.code === 'P0002')
    throw new HttpError(404, 'NOT_FOUND', 'Customer not found');
  if (error.code === 'P0001')
    throw new HttpError(409, 'STATE_CONFLICT', 'Customer state changed');
  if (error.code?.startsWith('23') || error.code?.startsWith('22'))
    throw new HttpError(
      400,
      'INVALID_DATA',
      'Data violates a database constraint',
    );
  throw new HttpError(
    503,
    'DATABASE_UNAVAILABLE',
    'Customer data is temporarily unavailable',
  );
}

function unwrap<T>(result: {
  data: T;
  error: { code?: string; message?: string } | null;
}): T {
  if (result.error) databaseError(result.error);
  return result.data;
}

export class CustomerRepository {
  private readonly db: SupabaseClient;

  constructor(db: SupabaseClient) {
    this.db = db;
  }

  async list(filters: z.output<typeof customerList>) {
    return unwrap(
      await this.db.rpc('list_customers', {
        p_page: filters.page,
        p_page_size: filters.pageSize,
        p_search: filters.search ?? null,
        p_status: filters.status ?? null,
        p_tag: filters.tag ?? null,
        p_segment_id: filters.segmentId ?? null,
        p_interest: filters.interest ?? null,
        p_consent: filters.consent ?? null,
        p_sort: filters.sort,
        p_order: filters.order,
      }),
    ) as { items: unknown[]; total: number };
  }

  async get(id: string) {
    const result = await this.db.rpc('list_customers', {
      p_page: 1,
      p_page_size: 1,
      p_search: null,
      p_status: null,
      p_tag: null,
      p_segment_id: null,
      p_interest: null,
      p_consent: null,
      p_sort: 'created_at',
      p_order: 'desc',
      p_id: id,
    });
    const data = unwrap(result) as { items: unknown[] };
    if (!data.items[0])
      throw new HttpError(404, 'NOT_FOUND', 'Customer not found');
    return data.items[0];
  }

  async save(input: {
    id?: string;
    phoneE164: string;
    displayName: string;
    preferredLanguage: string | null;
    status?: string;
    isTest: boolean;
    preferences: Record<string, unknown>;
    interests: string[];
    tags: string[];
    actor: string;
    activity: string;
  }) {
    const result = await this.db.rpc('save_customer', {
      p_id: input.id ?? null,
      p_phone_e164: input.phoneE164,
      p_display_name: input.displayName,
      p_preferred_language: input.preferredLanguage,
      p_status: input.status ?? null,
      p_is_test: input.isTest,
      p_preferences: input.preferences,
      p_interests: input.interests,
      p_tags: input.tags,
      p_actor: input.actor,
      p_activity: input.activity,
    });
    return unwrap(result) as string;
  }

  async recordConsent(
    id: string,
    input: z.output<typeof consentInput>,
    actor: string,
  ) {
    return unwrap(
      await this.db.rpc('record_customer_consent', {
        p_customer_id: id,
        p_decision: input.decision,
        p_source: input.source,
        p_evidence_reference: input.evidenceReference,
        p_occurred_at: input.occurredAt,
        p_actor: actor,
      }),
    );
  }

  async getContactPreferences(id: string) {
    return unwrap(
      await this.db.rpc('get_customer_contact_preferences', {
        p_customer_id: id,
      }),
    );
  }

  async saveContactPreferences(
    id: string,
    input: z.output<typeof contactPreferencesInput>,
    actor: string,
  ) {
    return unwrap(
      await this.db.rpc('save_customer_contact_preferences', {
        p_customer_id: id,
        p_timezone: input.timezone,
        p_days: input.days,
        p_start: input.start,
        p_end: input.end,
        p_actor: actor,
      }),
    );
  }

  async archive(id: string, actor: string) {
    unwrap(await this.db.rpc('archive_customer', { p_id: id, p_actor: actor }));
  }

  async activity(id: string, page: number, pageSize: number) {
    const result = await this.db
      .from('customer_activities')
      .select('id, activity_type, details, created_at, actor_id', {
        count: 'exact',
      })
      .eq('customer_id', id)
      .order('id', { ascending: false })
      .range((page - 1) * pageSize, page * pageSize - 1);
    if (result.error) databaseError(result.error);
    return { items: result.data, total: result.count ?? 0, page, pageSize };
  }

  async consent(id: string) {
    const result = await this.db
      .from('communication_consent_events')
      .select(
        'id, decision, source, evidence_reference, source_message_id, occurred_at, created_at, recorded_by',
        { count: 'exact' },
      )
      .eq('customer_id', id)
      .order('occurred_at', { ascending: false })
      .order('id', { ascending: false });
    if (result.error) databaseError(result.error);
    return result.data;
  }

  async marketingRestrictions(id: string) {
    const result = await this.db
      .from('customer_marketing_restrictions')
      .select(
        'id,kind,status,source_message_id,observed_at,created_at,resolved_at,resolved_by,resolution_reason',
      )
      .eq('customer_id', id)
      .order('created_at', { ascending: false });
    return unwrap(result);
  }

  async resolveMarketingRestriction(
    customerId: string,
    restrictionId: string,
    actor: string,
    reason: string,
  ) {
    return unwrap(
      await this.db.rpc('resolve_customer_marketing_restriction', {
        p_customer_id: customerId,
        p_restriction_id: restrictionId,
        p_actor: actor,
        p_reason: reason,
      }),
    );
  }

  async listSegments() {
    return unwrap(
      await this.db
        .from('segments')
        .select('id, name, description, status, created_at, updated_at')
        .order('name'),
    );
  }

  async listTags() {
    return unwrap(await this.db.from('tags').select('id, name').order('name'));
  }

  async createSegment(input: z.output<typeof segmentInput>) {
    const result = await this.db
      .from('segments')
      .insert({
        name: input.name,
        description: input.description,
        status: input.status,
      })
      .select('id, name, description, status')
      .single();
    return unwrap(result);
  }

  async updateSegment(id: string, input: z.output<typeof segmentInput>) {
    const result = await this.db
      .from('segments')
      .update({
        name: input.name,
        description: input.description,
        status: input.status,
      })
      .eq('id', id)
      .select('id, name, description, status')
      .maybeSingle();
    const segment = unwrap(result);
    if (!segment) throw new HttpError(404, 'NOT_FOUND', 'Segment not found');
    return segment;
  }

  async setSegments(id: string, segmentIds: string[], actor: string) {
    unwrap(
      await this.db.rpc('set_customer_segments', {
        p_customer_id: id,
        p_segment_ids: segmentIds,
        p_actor: actor,
      }),
    );
  }
}

export function createCustomerRepository(url: string, secretKey: string) {
  const db = createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    db: { retry: false },
  });
  return new CustomerRepository(db);
}

import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { ConversationRepository } from '../src/conversations/repository.ts';

const customerId = '10000000-0000-4000-8000-000000000001';
const conversationId = '20000000-0000-4000-8000-000000000001';

function repository(row: Record<string, unknown>) {
  const selects: string[] = [];
  const query = {
    select(fields: string) {
      selects.push(fields);
      return this;
    },
    eq() {
      return this;
    },
    maybeSingle: async () => ({ data: { id: conversationId }, error: null }),
    order() {
      return this;
    },
    range: async () => ({ data: [row], count: 1, error: null }),
  };
  const db = { from: () => query } as unknown as SupabaseClient;
  return { repository: new ConversationRepository(db), selects };
}

describe('message history contracts', () => {
  it('returns consistent snapshots and attribution in both histories', async () => {
    const row = {
      id: '30000000-0000-4000-8000-000000000001',
      message_type: 'template',
      direction: 'outbound',
      sender_origin: 'campaign',
      campaign_recipient_id: '40000000-0000-4000-8000-000000000001',
      message_snapshots: {
        template_name: 'greeting',
        rendering_status: 'complete',
        rendered_content: [{ type: 'BODY', text: 'नमस्ते आशा' }],
      },
    };
    const { repository: repo, selects } = repository(row);
    const conversation = await repo.messages(conversationId, {
      page: 1,
      pageSize: 20,
    });
    const customer = await repo.customerMessages(customerId, {
      page: 1,
      pageSize: 20,
    });
    expect(conversation.items).toEqual(customer.items);
    expect(conversation.items[0]).toMatchObject({
      sender_origin: 'campaign',
      rendering_status: 'complete',
      rendered_content: [{ text: 'नमस्ते आशा' }],
      template_snapshot: { template_name: 'greeting' },
    });
    expect(conversation.total).toBe(1);
    expect(selects[1]).toBe(selects[2]);
    expect(selects[1]).not.toContain('payload');
    expect(selects[1]).not.toContain('access_token');
  });

  it('marks a historical template without a snapshot unavailable', async () => {
    const { repository: repo } = repository({
      id: '30000000-0000-4000-8000-000000000002',
      message_type: 'template',
      direction: 'outbound',
      message_snapshots: null,
    });
    const result = await repo.customerMessages(customerId, {
      page: 2,
      pageSize: 10,
    });
    expect(result.items[0]).toMatchObject({
      rendering_status: 'unavailable',
      rendered_content: null,
      template_snapshot: null,
    });
  });
});

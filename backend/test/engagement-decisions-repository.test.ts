import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { EngagementRepository } from '../src/engagement/repository.ts';

const id = '11111111-1111-4111-8111-111111111111';
const row = {
  id: '22222222-2222-4222-8222-222222222222',
  source_message_id: '33333333-3333-4333-8333-333333333333',
  action: 'handoff', reason_codes: ['KNOWLEDGE_UNAVAILABLE'],
  status: 'handed_off', requested_at: null, follow_up_id: null,
  handoff_id: null, created_at: '2026-12-22T00:00:00Z',
};

function setup(result: { data: unknown; error: { code?: string; message?: string } | null }) {
  const limit = vi.fn().mockResolvedValue(result);
  const order = vi.fn().mockReturnValue({ limit });
  const eq = vi.fn().mockReturnValue({ order });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  const log = vi.fn();
  const repository = new EngagementRepository({ from } as unknown as SupabaseClient, log);
  return { repository, from, select, eq, order, limit, log };
}

describe('engagement decision database read', () => {
  it('selects the repository contract and returns non-empty decisions', async () => {
    const test = setup({ data: [row], error: null });
    expect(await test.repository.decisions(id)).toEqual([row]);
    expect(test.from).toHaveBeenCalledWith('engagement_decisions');
    expect(test.select).toHaveBeenCalledWith(
      'id,source_message_id,action,reason_codes,status,requested_at,follow_up_id,handoff_id,created_at',
    );
    expect(test.eq).toHaveBeenCalledWith('conversation_id', id);
    expect(test.order).toHaveBeenCalledWith('created_at', { ascending: false });
    expect(test.limit).toHaveBeenCalledWith(50);
    expect(test.log).not.toHaveBeenCalled();
  });

  it('logs only an allowlisted code and returns a sanitized HTTP error', async () => {
    const test = setup({ data: null, error: { code: '42501', message: 'private details' } });
    await expect(test.repository.decisions(id)).rejects.toMatchObject({
      status: 503, code: 'DATABASE_UNAVAILABLE',
      message: 'Engagement data is temporarily unavailable',
    });
    expect(test.log).toHaveBeenCalledWith('error', 'engagement.database_error', {
      operation: 'decisions', databaseCode: '42501',
    });
    expect(JSON.stringify(test.log.mock.calls)).not.toContain('private details');
  });

  it('does not log unexpected database error text as a code', async () => {
    const test = setup({ data: null, error: { code: 'secret token in code', message: 'private details' } });
    await expect(test.repository.decisions(id)).rejects.toMatchObject({ code: 'DATABASE_UNAVAILABLE' });
    expect(test.log).toHaveBeenCalledWith('error', 'engagement.database_error', {
      operation: 'decisions', databaseCode: 'unknown',
    });
  });
});

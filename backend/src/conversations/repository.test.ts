import { describe, expect, it, vi } from 'vitest';
import { ConversationRepository } from './repository.ts';

describe('conversation message history', () => {
  it('loads inbound and historical messages without reading staff profiles', async () => {
    const selects: string[] = [];
    const rows = [
      {
        id: 'inbound',
        direction: 'inbound',
        message_type: 'text',
        message_snapshots: null,
      },
      {
        id: 'legacy',
        direction: 'outbound',
        message_type: 'template',
        message_snapshots: null,
      },
    ];
    const db = {
      from: vi.fn(() => ({
        select: vi.fn((fields: string) => {
          selects.push(fields);
          return {
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: 'conversation' },
                error: null,
              }),
              order: () => ({
                range: async () => ({ data: rows, count: 2, error: null }),
              }),
            }),
          };
        }),
      })),
    };
    const repository = new ConversationRepository(db as never);
    const result = await repository.messages('conversation', {
      page: 1,
      pageSize: 30,
    });
    expect(selects[1]).not.toContain('staff_profiles(');
    expect(result.total).toBe(2);
    expect(result.items[0]).toMatchObject({
      id: 'inbound',
      rendering_status: null,
    });
    expect(result.items[1]).toMatchObject({
      id: 'legacy',
      rendering_status: 'unavailable',
    });
  });
});

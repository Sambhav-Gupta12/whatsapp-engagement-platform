import { describe, expect, it } from 'vitest';
import { fixedResponse } from '../src/engagement/responses.ts';
import type { EngagementSnapshot } from '../src/engagement/repository.ts';

const latest = {
  id: 'latest',
  body: 'hello',
  createdAt: '2026-12-20T10:00:00Z',
  messageType: 'text',
};
const base = { latest, recentMessages: [] } as unknown as EngagementSnapshot;
const prior = {
  direction: 'inbound' as const,
  body: 'Earlier question',
  createdAt: '2026-12-20T09:00:00Z',
};
describe('fixed customer replies', () => {
  it.each(['en', 'hi', 'hinglish'] as const)(
    'uses a disclosed initial %s greeting',
    (language) => {
      expect(fixedResponse('greeting', language, base)).toMatch(
        /^(Automated assistant: |स्वचालित सहायक: |AI assistant: )/,
      );
    },
  );
  it('continues a conversation and deterministically avoids an accepted repeated greeting', () => {
    const state = { ...base, recentMessages: [prior] };
    const first = fixedResponse('greeting', 'en', state);
    expect(first).toContain('Hello again');
    const repeated = {
      ...state,
      recentMessages: [
        {
          direction: 'outbound' as const,
          body: first,
          createdAt: '2026-12-20T09:30:00Z',
        },
        prior,
      ],
    };
    expect(fixedResponse('greeting', 'en', repeated)).toContain(
      'Hi! What can I help with now?',
    );
    expect(fixedResponse('greeting', 'en', repeated)).toBe(
      fixedResponse('greeting', 'en', repeated),
    );
  });
  it('ignores failed or unsent history supplied by the repository eligibility filter', () => {
    expect(
      fixedResponse('greeting', 'en', { ...base, recentMessages: [prior] }),
    ).toContain('Hello again');
    expect(fixedResponse('greeting', 'en', base)).toContain('Hello!');
  });
  it('varies repeated follow-up clarification without promising a scheduled action', () => {
    const state = { ...base, recentMessages: [prior] };
    const first = fixedResponse('follow_up_time', 'hinglish', state);
    const second = fixedResponse('follow_up_time', 'hinglish', {
      ...state,
      recentMessages: [
        {
          direction: 'outbound',
          body: first,
          createdAt: '2026-12-20T09:30:00Z',
        },
        prior,
      ],
    });
    expect(second).not.toBe(first);
    expect(second).toContain('AI assistant:');
    expect(second).not.toMatch(/scheduled|booked|assigned/i);
  });
});

import { describe, expect, it } from 'vitest';
import {
  parseCalendarFollowUpTime,
  parseRelativeFollowUpTime,
  validateFollowUpTime,
} from '../src/engagement/follow-up-time.ts';

const now = new Date('2026-12-17T04:00:00.000Z');

describe('follow-up scheduling', () => {
  it('resolves relative durations from the server reference', () => {
    expect(parseRelativeFollowUpTime('Remind me in 5 minutes', now)).toBe(
      '2026-12-17T04:05:00.000Z',
    );
    expect(parseRelativeFollowUpTime('Contact me in 2 hours', now)).toBe(
      '2026-12-17T06:00:00.000Z',
    );
    expect(parseRelativeFollowUpTime('Remind me in 1 minute', now)).toBeNull();
  });
  it('resolves calendar requests in the customer timezone', () => {
    expect(
      parseCalendarFollowUpTime(
        'Follow up tomorrow at 11 AM',
        now,
        'Asia/Kolkata',
      ),
    ).toBe('2026-12-18T05:30:00.000Z');
    expect(
      parseCalendarFollowUpTime(
        'Remind me next Monday at 3 PM',
        now,
        'Asia/Kolkata',
      ),
    ).toBe('2026-12-21T09:30:00.000Z');
    expect(
      parseCalendarFollowUpTime(
        'Follow up tomorrow at 11 AM',
        now,
        'America/New_York',
      ),
    ).toBe('2026-12-17T16:00:00.000Z');
  });
  it('rejects vague, invalid and out-of-range requests', () => {
    expect(parseRelativeFollowUpTime('Remind me later', now)).toBeNull();
    expect(
      parseCalendarFollowUpTime('Tomorrow at 13 PM', now, 'Asia/Kolkata'),
    ).toBeNull();
    expect(validateFollowUpTime('2026-12-17T04:05:00+05:30', now)).toBeNull();
    expect(validateFollowUpTime('2026-12-17T11:00:00+05:30', now)).toBe(
      '2026-12-17T05:30:00.000Z',
    );
    expect(validateFollowUpTime('2027-04-17T11:00:00+05:30', now)).toBeNull();
  });
});

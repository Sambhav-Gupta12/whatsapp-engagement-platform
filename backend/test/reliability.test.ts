import { describe, expect, it } from 'vitest';
import {
  explicitPurchaseInterest,
  salesAssistanceRequest,
  unsupportedActionPromise,
} from '../src/engagement/service.ts';
import {
  parseCalendarFollowUpTime,
  parseRelativeFollowUpTime,
} from '../src/engagement/follow-up-time.ts';
const now = new Date('2026-12-21T23:11:00Z');
describe('14I.6 reliability', () => {
  it.each([
    "I've decided to purchase the premium plan.",
    'I would like to purchase it.',
    'Main premium plan kharidna chahta hoon.',
    'मैं प्रीमियम प्लान खरीदना चाहता हूँ।',
    'मैंने प्रीमियम प्लान खरीदने का फैसला किया है।',
  ])('captures %s', (text) =>
    expect(explicitPurchaseInterest(text)).toBe(true),
  );
  it.each([
    'I am interested in your premium plan.',
    'Can you tell me how to purchase it?',
    'I might buy it.',
    'I do not want to purchase it.',
    'If I want to purchase it',
    'He said "I want to buy it"',
    'Main plan nahi kharidna chahta hoon.',
    'मैं प्लान नहीं खरीदना चाहता हूँ।',
  ])('rejects %s', (text) =>
    expect(explicitPurchaseInterest(text)).toBe(false),
  );
  it.each([
    'today at 11 AM IST',
    'Aaj 11 baje subah',
    'on 22 December 2026 at 11:00 AM IST (UTC+05:30)',
  ])('resolves %s', (text) =>
    expect(parseCalendarFollowUpTime(text, now, 'Asia/Kolkata')).toBe(
      '2026-12-22T05:30:00.000Z',
    ),
  );
  it.each(['Tomorrow at 3 PM', 'Kal 3 baje afternoon', 'कल दोपहर 3 बजे।'])(
    'tomorrow %s',
    (text) =>
      expect(parseCalendarFollowUpTime(text, now, 'Asia/Kolkata')).toBe(
        '2026-12-23T09:30:00.000Z',
      ),
  );
  it.each([
    'today at 3 AM IST',
    'Kal 3 baje',
    '31 February 2027 at 11 AM',
    'tomorrow at 13 PM',
    'tomorrow at 3 PM CST',
  ])('rejects ambiguous or invalid %s', (text) =>
    expect(parseCalendarFollowUpTime(text, now, 'Asia/Kolkata')).toBeNull(),
  );
  it('word duration', () =>
    expect(parseRelativeFollowUpTime('In two hours', now)).toBe(
      '2026-12-22T01:11:00.000Z',
    ));
  it('sales assistance versus information', () => {
    expect(
      salesAssistanceRequest(
        'Can someone help me with the payment and activation?',
      ),
    ).toBe(true);
    expect(salesAssistanceRequest('Can you tell me how to purchase it?')).toBe(
      false,
    );
  });
  it('unsupported promises', () => {
    expect(
      unsupportedActionPromise(
        'A sales representative will assist you shortly with payment instructions.',
      ),
    ).toBe(true);
    expect(unsupportedActionPromise('Your subscription is activated.')).toBe(
      true,
    );
    expect(
      unsupportedActionPromise(
        'The purchase process includes payment instructions.',
      ),
    ).toBe(false);
  });
});
it('uses explicit offset across midnight independently of customer timezone', () =>
  expect(
    parseCalendarFollowUpTime(
      'today at 11 AM UTC+05:30',
      new Date('2026-12-21T23:11:00Z'),
      'America/New_York',
    ),
  ).toBe('2026-12-22T05:30:00.000Z'));
it('explicit IST overrides customer timezone', () =>
  expect(
    parseCalendarFollowUpTime(
      '22 December 2026 at 11 AM IST',
      new Date('2026-12-21T23:11:00Z'),
      'America/New_York',
    ),
  ).toBe('2026-12-22T05:30:00.000Z'));

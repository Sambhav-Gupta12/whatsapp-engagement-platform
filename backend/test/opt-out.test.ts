import { describe, expect, it } from 'vitest';
import { classifyCommunicationRestriction as classify } from '../src/whatsapp/opt-out.ts';

describe('deterministic communication restriction classification', () => {
  it.each([
    'STOP',
    '  unsubscribe  ',
    'OPT   OUT!',
    'Please stop messaging me',
    'Do not contact me again',
    "Don't send me any more messages",
    'Mujhe message mat bhejo',
    'Mujhe dobara contact mat karna',
    'मुझे मैसेज मत भेजिए',
    'मुझे दोबारा संपर्क मत करना',
  ])('recognizes global opt-out: %s', (message) => {
    expect(classify(message)).toBe('global_opt_out');
  });

  it.each([
    'Stop sending promotional offers',
    "I don't want marketing messages",
    'Mujhe promotional messages mat bhejo',
    'मुझे प्रचार वाले संदेश मत भेजिए',
  ])('recognizes marketing-only opt-out: %s', (message) => {
    expect(classify(message)).toBe('marketing_opt_out');
  });

  it.each([
    'Too many messages',
    'Can you reduce the promotions you send me',
    'Can you reduce the promotions you send me?',
    'Please stop sending updates',
  ])('places plausible but unclear requests on hold: %s', (message) => {
    expect(classify(message)).toBe('marketing_hold');
  });

  it.each([
    "I don't want the Premium Plan",
    'Stop my subscription renewal',
    "Don't stop sending me updates",
    "I don't want automated reports",
    'Contact me next month instead',
    'How can I unsubscribe?',
    'My colleague said STOP',
    'I am not interested in this particular product',
    '"STOP"',
    'What is the price?',
  ])('does not infer an opt-out from: %s', (message) => {
    expect(classify(message)).toBeNull();
  });
});

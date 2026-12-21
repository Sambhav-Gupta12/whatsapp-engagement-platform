import type { EngagementSnapshot } from './repository.ts';

type Language = 'en' | 'hi' | 'hinglish';
type Kind = 'greeting' | 'follow_up_time';
const disclosure: Record<Language, string> = {
  en: 'Automated assistant: ',
  hi: 'स्वचालित सहायक: ',
  hinglish: 'AI assistant: ',
};
const wording: Record<
  Kind,
  Record<Language, { initial: string[]; continuing: string[] }>
> = {
  greeting: {
    en: {
      initial: ['Hello! How can I help?', 'Hi! What can I help you with?'],
      continuing: [
        'Hello again! What would you like to ask?',
        'Hi! What can I help with now?',
      ],
    },
    hi: {
      initial: ['नमस्ते! मैं आपकी कैसे मदद कर सकता हूँ?', 'नमस्ते! आप क्या जानना चाहेंगे?'],
      continuing: [
        'फिर से नमस्ते! आप क्या पूछना चाहेंगे?',
        'नमस्ते! अब मैं किस बारे में मदद करूँ?',
      ],
    },
    hinglish: {
      initial: [
        'Namaste! Main aapki kaise madad kar sakta hoon?',
        'Hi! Aap kya jaanna chahenge?',
      ],
      continuing: [
        'Namaste! Ab aap kya poochna chahenge?',
        'Hi! Ab kis baare mein madad karoon?',
      ],
    },
  },
  follow_up_time: {
    en: {
      initial: [
        'What time would you like us to follow up?',
        'Which time would work for a follow-up?',
      ],
      continuing: [
        'Could you share a specific time for the follow-up?',
        'What time should we use for the follow-up?',
      ],
    },
    hi: {
      initial: [
        'हम आपसे किस समय संपर्क करें?',
        'बाद में संपर्क करने के लिए कौन सा समय ठीक रहेगा?',
      ],
      continuing: [
        'कृपया संपर्क के लिए एक निश्चित समय बताएं।',
        'बाद में संपर्क करने के लिए कौन सा समय रखें?',
      ],
    },
    hinglish: {
      initial: [
        'Hum aapse kis time follow up karein?',
        'Follow-up ke liye kaunsa time theek rahega?',
      ],
      continuing: [
        'Follow-up ke liye ek specific time bata dijiye.',
        'Follow-up ke liye kaunsa time rakhein?',
      ],
    },
  },
};

export function fixedResponse(
  kind: Kind,
  language: Language,
  snapshot: EngagementSnapshot,
): string {
  const history = (snapshot.recentMessages ?? [])
    .filter((row) => row.createdAt < (snapshot.latest?.createdAt ?? ''))
    .slice(0, 15);
  const continuing = history.length > 0;
  const variants =
    wording[kind][language][continuing ? 'continuing' : 'initial'];
  const recentOutbound = history
    .filter((row) => row.direction === 'outbound')
    .map((row) => row.body);
  const selected =
    variants.find(
      (variant) => !recentOutbound.includes(disclosure[language] + variant),
    ) ?? variants[0]!;
  return disclosure[language] + selected;
}

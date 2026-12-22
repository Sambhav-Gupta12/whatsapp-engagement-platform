import type { EngagementSnapshot } from './repository.ts';

type Language = 'en' | 'hi' | 'hinglish';
type Kind = 'greeting' | 'follow_up_time' | 'follow_up_intent';
export function standaloneAcknowledgement(body: string): 'en' | 'hi' | 'hinglish' | null {
  const normalized = body.trim().toLocaleLowerCase().replace(/[.!?।\s]+$/u, '').trim();
  if (/^(thanks|thank you|thanks a lot|okay|ok|got it|understood)$/u.test(normalized)) return 'en';
  if (/^(धन्यवाद|शुक्रिया|ठीक है)$/u.test(normalized)) return 'hi';
  if (/^(dhanyavaad|shukriya|theek hai)$/u.test(normalized)) return 'hinglish';
  return null;
}
export function acknowledgementResponse(language: Language): string {
  return disclosure[language] + (language === 'hi' ? 'आपका स्वागत है!' : language === 'hinglish' ? 'Koi baat nahi! Khushi hui madad karke.' : "You're welcome! Happy to help.");
}
export const disclosure: Record<Language, string> = {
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
  follow_up_intent: {
    en: {
      initial: ['Would you like us to contact you later?'],
      continuing: ['Would you like us to contact you later?'],
    },
    hi: {
      initial: ['क्या आप चाहते हैं कि हम आपसे बाद में संपर्क करें?'],
      continuing: ['क्या आप चाहते हैं कि हम आपसे बाद में संपर्क करें?'],
    },
    hinglish: {
      initial: ['Kya aap chahte hain ki hum aapse baad mein contact karein?'],
      continuing: [
        'Kya aap chahte hain ki hum aapse baad mein contact karein?',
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

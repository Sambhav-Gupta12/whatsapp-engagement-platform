// Separate from synthetic-v1 so historical cohort comparisons remain stable.
export const contextualCases = [
  { id: 'explain-after-topic', question: 'Can you explain it briefly?', history: ['Tell me about Orbit'], expected: 'orbit' },
  { id: 'tell-more-after-reply', question: 'Tell me more.', history: ['Orbit plan', 'Automated assistant: Orbit costs 100 credits per month.'], expected: 'orbit' },
  { id: 'ambiguous-topics', question: 'Tell me more.', history: ['Compare Orbit and Nova'], expected: null },
  { id: 'unrelated-history', question: 'Tell me more.', history: ['Tell me about Orbit', 'What is the weather today?'], expected: null },
  { id: 'explicit-change', question: 'What does Nova include?', history: ['Tell me about Orbit'], expected: 'nova' },
] as const;

export const broadCases = [
  { id: 'services-en', question: 'What services do you offer?', expected: true },
  { id: 'services-hinglish', question: 'Aapki seva kya hai?', expected: true },
  { id: 'services-hindi', question: 'आपकी सेवा क्या है?', expected: true },
  { id: 'unverified-overview', question: 'What services do you offer?', expected: false },
] as const;

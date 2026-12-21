import { expect, it } from 'vitest';
import { selectRelevantArticles } from '../src/ai/service.ts';
import { article } from '../eval/scenarios.ts';
import { subscriptionArticles, subscriptionHistory } from '../eval/subscription-context.ts';

it('retrieves verified plan facts for a monthly follow-up after the plan was named', () => {
  expect(
    selectRelevantArticles([article], 'And is that monthly?', 'en', [
      {
        id: '1',
        direction: 'inbound',
        body: 'Tell me about the Orbit plan price.',
        createdAt: '2026-12-20T09:00:00Z',
      },
    ]).map((item) => item.id),
  ).toEqual([article.id]);
});

it('matches pricing concepts across scripts and rejects unrelated facts', () => {
  for (const [question, language] of [
    ['What is the Orbit price?', 'en'],
    ['Orbit की कीमत क्या है?', 'hi'],
    ['Orbit ka price kitna hai?', 'hinglish'],
  ] as const) {
    expect(
      selectRelevantArticles([article], question, language).map(
        (item) => item.id,
      ),
    ).toEqual([article.id]);
  }
  expect(
    selectRelevantArticles([article], 'Do you offer refunds?', 'en'),
  ).toEqual([]);
});

it('keeps an explicit new subject ahead of old conversation hints', () => {
  const other = {
    ...article,
    id: '00000000-0000-4000-8000-000000008003',
    article_key: 'nova_plan',
    title: 'Nova plan facts',
    body: 'Nova includes email support.',
  };
  const history = [
    {
      id: '1',
      direction: 'inbound' as const,
      body: 'Orbit plan price',
      createdAt: '2026-12-20T09:00:00Z',
    },
  ];
  expect(
    selectRelevantArticles(
      [article, other],
      'Does Nova include support?',
      'en',
      history,
    )[0]?.id,
  ).toBe(other.id);
});

it('is deterministic and ignores unverified entries', () => {
  const revoked = {
    ...article,
    id: '00000000-0000-4000-8000-000000008004',
    status: 'draft' as 'verified',
  };
  expect(
    selectRelevantArticles([revoked, article], 'Orbit price?', 'en').map(
      (item) => item.id,
    ),
  ).toEqual([article.id]);
});

it('resolves a short follow-up from the immediately preceding verified topic', () => {
  expect(selectRelevantArticles([article], 'Can you explain it briefly?', 'en', [{ id: '1', direction: 'inbound', body: 'Tell me about Orbit', createdAt: '2026-12-20T09:00:00Z' }]).map((item) => item.id)).toEqual([article.id]);
});

it('does not use failed outbound text or guess between two named topics', () => {
  const other = { ...article, id: '00000000-0000-4000-8000-000000008003', article_key: 'nova_plan', title: 'Nova plan facts' };
  expect(selectRelevantArticles([article], 'Tell me more.', 'en', [{ id: '1', direction: 'outbound', body: 'Orbit plan facts', createdAt: '2026-12-20T09:00:00Z', status: 'failed' }])).toEqual([]);
  expect(selectRelevantArticles([article, other], 'Tell me more.', 'en', [{ id: '1', direction: 'inbound', body: 'Compare Orbit and Nova', createdAt: '2026-12-20T09:00:00Z' }])).toEqual([]);
});

it('matches broad enquiries only to relevant verified overview facts', () => {
  const overview = { ...article, article_key: 'business_services', title: 'Our services and offerings', body: 'We offer verified support services.' };
  const specific = { ...article, id: '00000000-0000-4000-8000-000000008005', article_key: 'email_service', title: 'Email service', body: 'We offer an email service.' };
  expect(selectRelevantArticles([specific, overview], 'What services do you offer?', 'en')[0]?.id).toBe(overview.id);
  for (const question of ['What services do you offer?', 'Aapki seva kya hai?', 'आपकी सेवा क्या है?']) {
    expect(selectRelevantArticles([overview], question, 'en').map((item) => item.id)).toEqual([overview.id]);
  }
  expect(selectRelevantArticles([article], 'What services do you offer?', 'en')).toEqual([]);
});

it.each([
  [false, 'Can you explain it briefly?', 'subscription_pricing'],
  [true, 'Can you explain it briefly?', 'subscription_plans'],
  [true, 'Tell me more.', 'subscription_plans'],
] as const)('resolves overlapping subscription articles (%s, %s)', (feature, question, expected) => {
  const selected = selectRelevantArticles(subscriptionArticles, question, 'en', subscriptionHistory(feature));
  expect(selected[0]?.article_key).toBe(expected);
  expect(selected.length).toBeGreaterThan(1);
});


it('keeps a named topic change and rejects ambiguity across distinct topics', () => {
  const unrelated = { ...article, article_key: 'orbit_plan', title: 'Orbit plan', body: 'Orbit costs 100 credits.' };
  expect(selectRelevantArticles([...subscriptionArticles, unrelated], 'Tell me more.', 'en', [{ id: 'prior', direction: 'inbound', body: 'Compare Premium and Orbit', createdAt: '2026-12-20T09:00:00Z' }])).toEqual([]);
  expect(selectRelevantArticles([...subscriptionArticles, unrelated], 'Tell me more about Orbit.', 'en', subscriptionHistory(false))[0]?.id).toBe(unrelated.id);
  expect(selectRelevantArticles(subscriptionArticles, 'What is the refund policy?', 'en', subscriptionHistory(false))).toEqual([]);
  expect(selectRelevantArticles(subscriptionArticles, 'Tell me more about refunds.', 'en', subscriptionHistory(false))).toEqual([]);
});

it.each(['Basic or Premium?', 'Basic and Premium?'])('rejects a choice between plans covered by the same articles (%s)', (body) => {
  expect(selectRelevantArticles(subscriptionArticles, 'Tell me more.', 'en', [{ id: 'prior', direction: 'inbound', body, createdAt: '2026-12-20T09:00:00Z' }])).toEqual([]);
});
const listedPlans = [
  { id: 'prior', direction: 'inbound' as const, body: 'Aap kaun se subscription plans offer karte ho?', createdAt: '2026-12-20T09:00:00Z' },
  { id: 'answer', direction: 'outbound' as const, body: 'AI assistant: Hum do subscription plans offer karte hain: Basic Plan, jo INR 499 per month ka hai, aur Premium Plan, jo INR 999 per month ka hai.', createdAt: '2026-12-20T09:01:00Z', submissionOutcome: 'accepted' as const },
];

it.each([
  ['What is the difference between them?', 'en'],
  ['Dono mein kya difference hai?', 'hinglish'],
  ['दोनों में क्या अंतर है?', 'hi'],
] as const)('retrieves complementary facts for contextual comparison (%s)', (question, language) => {
  const keys = selectRelevantArticles(subscriptionArticles, question, language, listedPlans).map(item => item.article_key);
  expect(keys).toContain('subscription_plans');
  expect(keys).toContain('subscription_pricing');
});

it.each([
  ['Isme kya milega?', 'hinglish'],
  ['इसके बारे में और बताइए।', 'hi'],
] as const)('resolves singular references (%s)', (question, language) => {
  expect(selectRelevantArticles(subscriptionArticles, question, language, subscriptionHistory(false)).map(item => item.article_key)).toContain('subscription_plans');
});

it('retrieves plans in a mixed greeting and enquiry', () => {
  expect(selectRelevantArticles(subscriptionArticles, 'Namaste, aap kaun kaun se plans offer karte ho?', 'hinglish').map(item => item.article_key)).toContain('subscription_plans');
});

it.each(['Tell me more.', 'Isme kya milega?', 'इसके बारे में और बताइए।'] as const)('does not choose one plan from an unresolved list (%s)', (question) => {
  expect(selectRelevantArticles(subscriptionArticles, question, 'hinglish', listedPlans)).toEqual([]);
});

it('combines distinct verified articles for an explicitly requested comparison', () => {
  const basic = { ...article, article_key: 'basic_plan', title: 'Basic plan', body: 'Basic includes email support.' };
  const premium = { ...article, id: subscriptionArticles[0]!.id, article_key: 'premium_plan', title: 'Premium plan', body: 'Premium includes advanced analytics.' };
  expect(selectRelevantArticles([basic, premium], 'दोनों में क्या अंतर है?', 'hi', listedPlans)).toEqual(expect.arrayContaining([basic, premium]));
});

it('does not revive an earlier topic after an unrelated inbound request', () => {
  const history = [...listedPlans, { id: 'new', direction: 'inbound' as const, body: 'What about refunds?', createdAt: '2026-12-20T09:02:00Z' }];
  expect(selectRelevantArticles(subscriptionArticles, 'इसके बारे में और बताइए।', 'hi', history)).toEqual([]);
  expect(selectRelevantArticles(subscriptionArticles, 'Dono mein kya difference hai?', 'hinglish')).toEqual([]);
});

it('uses verified Hindi knowledge for Roman Hindi and preserves English fallback', () => {
  const hindi = { ...article, language: 'hi' as const, article_key: 'subscription_plans', title: 'सदस्यता योजनाएं', body: 'Basic और Premium योजनाएं उपलब्ध हैं।' };
  expect(selectRelevantArticles([hindi], 'Kaun se plans hain?', 'hinglish')).toEqual([hindi]);
  expect(selectRelevantArticles(subscriptionArticles, 'नमस्ते, कौन से प्लान हैं?', 'hi')).toContain(subscriptionArticles[1]);
});

it.each([
  'Why did you recommend that?',
  'Why should I choose it?',
  'Ye mere liye sahi kyun hai?',
])('grounds the preceding recommendation: %s', (query) => {
  const history = subscriptionHistory(false);
  const last = history.at(-1)!;
  last.body = 'I recommend the Basic plan for its reporting and email support.';
  const selected = () =>
    selectRelevantArticles(subscriptionArticles, query, 'en', history);
  expect(selected()).toEqual(
    expect.arrayContaining(subscriptionArticles.slice(0, 2)),
  );
  last.body = 'I recommend Basic or Premium.';
  expect(selected()).toEqual([]);
  last.body = 'I recommend the Basic plan.';
  last.status = 'failed';
  expect(selected()).toEqual([]);
});

it('requires verified details for the recommended plan', () => {
  const history = subscriptionHistory(false);
  history[1]!.body = 'I recommend the Basic plan.';
  const overview = {
    ...subscriptionArticles[0]!,
    body: 'The Basic Plan is available.',
  };
  expect(
    selectRelevantArticles(
      [overview],
      'Why should I choose it?',
      'en',
      history,
    ),
  ).toEqual([]);
});

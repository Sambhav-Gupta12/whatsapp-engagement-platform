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

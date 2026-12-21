import { expect, it } from 'vitest';
import { selectRelevantArticles } from '../src/ai/service.ts';
import { article } from '../eval/scenarios.ts';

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

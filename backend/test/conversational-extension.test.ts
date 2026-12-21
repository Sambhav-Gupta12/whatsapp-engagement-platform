import { expect, it } from 'vitest';
import { contextualCases, broadCases } from '../eval/conversational-extension.ts';
import { article } from '../eval/scenarios.ts';
import { selectRelevantArticles } from '../src/ai/retrieval.ts';

const nova = { ...article, id: '00000000-0000-4000-8000-000000008003', article_key: 'nova_plan', title: 'Nova plan facts', body: 'Nova includes email support.' };
const overview = { ...article, id: '00000000-0000-4000-8000-000000008004', article_key: 'business_services', title: 'Our services and offerings', body: 'We offer verified support services.' };

it.each(contextualCases)('$id', ({ question, history, expected }) => {
  const messages = history.map((body, index) => ({ id: String(index), direction: index === 1 && body.startsWith('Automated assistant:') ? 'outbound' as const : 'inbound' as const, body, createdAt: `2026-12-20T09:0${index}:00Z`, submissionOutcome: 'accepted' }));
  const selected = selectRelevantArticles([article, nova], question, 'en', messages);
  expect(selected.map((item) => item.article_key.split('_')[0])).toEqual(expected ? [expected] : []);
});

it.each(broadCases)('$id', ({ question, expected }) => {
  const selected = selectRelevantArticles(expected ? [overview] : [article], question, 'en');
  expect(selected.length > 0).toBe(expected);
});

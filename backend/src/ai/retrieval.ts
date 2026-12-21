import type { VerifiedArticle } from '../knowledge/validation.ts';
import type { ContextMessage } from './context.ts';
import type { ReplyMemory } from './context-builder.ts';

type Language = 'en' | 'hi' | 'hinglish';
const STOP = new Set(
  'the and for with what when this that your you are can is it of in on to a an and or does do tell me about plan hai kya aap mujhe please ka ki ke aur है क्या की का के और'.split(
    ' ',
  ),
);
const CONCEPTS: Record<string, string[]> = {
  price: [
    'price',
    'pricing',
    'cost',
    'rate',
    'charge',
    'charges',
    'कीमत',
    'दाम',
    'मूल्य',
    'kitna',
    'kitni',
    'paisa',
    'paise',
  ],
  month: [
    'month',
    'monthly',
    'महीना',
    'महीने',
    'मासिक',
    'mahina',
    'mahine',
    'mahineka',
    'permonth',
  ],
  support: ['support', 'helpdesk', 'सहायता', 'सपोर्ट', 'madad'],
  year: ['year', 'yearly', 'annual', 'साल', 'वार्षिक', 'saal'],
};
const CONTEXT_REQUEST = /\b(?:explain (?:it|that|this)|tell me more|how does (?:that|it|this) work|what does (?:that|it|this) include|can you elaborate|is (?:that|it|this) included|uske baare mein batao|isko thoda explain karo)\b/i;
const BROAD_ALIASES: Record<string, string[]> = {
  product: ['products', 'utpaad', 'उत्पाद'], service: ['services', 'seva', 'sevayein', 'सेवा', 'सेवाएं'],
  offering: ['offerings', 'peshkash', 'पेशकश'], plan: ['plans', 'yojana', 'योजना'],
  subscription: ['subscriptions', 'sadasyata', 'सदस्यता'], feature: ['features', 'suvidha', 'सुविधा', 'सुविधाएं'],
};
const ALIAS = new Map(
  Object.entries({ ...CONCEPTS, ...BROAD_ALIASES }).flatMap(([concept, words]) =>
    words.map((word) => [word, concept]),
  ),
);
function words(value: string): string[] {
  const normalized = value.normalize('NFKC').toLocaleLowerCase();
  return [
    ...new Set(
      (normalized.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
        .map((word) => ALIAS.get(word) ?? word)
        .filter((word) => word.length >= 3 && !STOP.has(word)),
    ),
  ].slice(0, 40);
}
function score(article: VerifiedArticle, terms: string[]) {
  const key = new Set(words(article.article_key.replaceAll('_', ' ')));
  const title = new Set(words(article.title));
  const body = new Set(words(article.body));
  return terms.reduce(
    (sum, term) =>
      sum + (key.has(term) ? 5 : title.has(term) ? 4 : body.has(term) ? 2 : 0),
    0,
  );
}
export function selectRelevantArticles(
  articles: VerifiedArticle[],
  question: string,
  language: Language,
  history: ContextMessage[] = [],
  memory: ReplyMemory[] = [],
) {
  const latest = words(question);
  if (!latest.length) return [];
  const broad = latest.some((term) => Object.hasOwn(BROAD_ALIASES, term));
  const eligible = articles.filter((article) => article.status === 'verified' && (article.language === language || article.language === 'en'));
  const explicit = latest.some((term) =>
    articles.some(
      (article) =>
        words(`${article.article_key} ${article.title}`).includes(term) &&
        !CONCEPTS[term],
    ),
  );
  const hints = explicit
    ? []
    : [
        ...history
          .filter((message) => message.direction === 'inbound')
          .slice(-3)
          .reverse()
          .flatMap((message) => words(message.body).slice(0, 12)),
        ...memory
          .filter(
            (item) =>
              item.polarity !== 'negative' &&
              ['interest', 'requirement'].includes(item.kind),
          )
          .slice(0, 3)
          .flatMap((item) =>
            words(`${item.subject ?? ''} ${item.value}`).slice(0, 8),
          ),
      ];
  if (CONTEXT_REQUEST.test(question) && !explicit) {
    for (const message of [...history].reverse().slice(0, 6)) {
      if (message.direction === 'outbound' && !(message.submissionOutcome === 'accepted' || (message.submissionOutcome == null && ['sent', 'delivered', 'read'].includes(message.status ?? '')))) continue;
      const terms = words(message.body);
      const matches = eligible.filter((article) => words(`${article.article_key} ${article.title}`).some((term) => terms.includes(term) && !CONCEPTS[term]));
      if (matches.length === 1) return matches;
      if (matches.length > 1) return [];
      if (message.direction === 'inbound' && terms.length >= 2) return [];
    }
    return [];
  }
  return articles
    .filter(
      (article) =>
        article.status === 'verified' &&
        (article.language === language || article.language === 'en'),
    )
    .map((article) => {
      const direct = score(article, latest);
      const context = score(article, [...new Set(hints)]) * 0.25;
      const overview = broad && /\b(overview|business|general)\b/i.test(`${article.article_key.replaceAll('_', ' ')} ${article.title}`) && direct >= 2 ? 2 : 0;
      return { article, direct, total: direct + Math.min(context, 3) + overview };
    })
    .filter((item) => item.direct >= 2 && item.total >= 2)
    .sort(
      (a, b) =>
        b.total - a.total ||
        b.direct - a.direct ||
        a.article.id.localeCompare(b.article.id),
    )
    .slice(0, 4)
    .map((item) => item.article);
}

import type { VerifiedArticle } from '../knowledge/validation.ts';
import type { ContextMessage } from './context.ts';
import type { ReplyMemory } from './context-builder.ts';

type Language = 'en' | 'hi' | 'hinglish';
const STOP = new Set(
  'the and for with what when this that your you are can is it of in on to a an and or does do tell me about hai kya aap mujhe please ka ki ke aur है क्या की का के और'.split(
    ' ',
  ),
);
const CONCEPTS: Record<string, string[]> = {
  price: [
    'price',
    'pricing',
    'cost',
    'costs',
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
const ELABORATION_REQUEST = /\b(?:tell me more|can you elaborate)\b/i;
// Recognize conversational roles independently of spelling, script and word order.
const SINGULAR = new Set(
  'it its that this one isme ismein usme usmein iska uska iski uski isko usko iske uske इसमें इसमे उसमें उसका इसका इसके उसके इसे उसे यह वह'.split(
    ' ',
  ),
);
const PLURAL = new Set(
  'them both these those dono donon donoh दोनों दोनो उनमें इनमें इनके उनके'.split(' '),
);
const COMPARISON = new Set(
  'difference differences compare comparison versus vs antar farak fark अंतर अन्तर फर्क तुलना'.split(
    ' ',
  ),
);
const SET_CONNECTORS = new Set('between or and aur ya और या'.split(' '));
const DETAIL = new Set(
  'explain elaborate more include includes included get work details detail batao bataye batayen bataiye batayein batana milega milegi milta milti milenge samjhao samjhaiye बताओ बताएं बताइए बताये मिलेगा मिलेगी मिलता मिलती मिलेंगे समझाओ समझाइए'.split(
    ' ',
  ),
);
const REQUEST_WORDS = new Set(
  'can could would how what which between about tell me please briefly further little bit simple words more does do is are the and in on to of ka ki ke ko kya hai hain mein me baare bare aur thoda zara kaise kaun se aap karo namaste namaskar hello hi hey में मे बारे और क्या है हैं कैसे कृपया थोड़ा कौन से नमस्ते नमस्कार के की का को करो'.split(
    ' ',
  ),
);

function tokens(value: string): string[] {
  return (
    value
      .normalize('NFKC')
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
  );
}

function contextualRequest(value: string) {
  const terms = tokens(value);
  const comparison = terms.some((term) => COMPARISON.has(term));
  const plural = terms.some((term) => PLURAL.has(term));
  const reference = plural || terms.some((term) => SINGULAR.has(term));
  const contextual =
    ELABORATION_REQUEST.test(value) ||
    comparison ||
    (reference &&
      terms.some(
        (term) =>
          DETAIL.has(term) || Object.hasOwn(CONCEPTS, ALIAS.get(term) ?? term),
      ));
  const residual = terms.filter(
    (term) =>
      !SINGULAR.has(term) &&
      !PLURAL.has(term) &&
      !COMPARISON.has(term) &&
      !DETAIL.has(term) &&
      !REQUEST_WORDS.has(term),
  );
  return {
    contextual,
    comparison: comparison || plural,
    reference,
    residual: words(residual.join(' ')),
  };
}
const BROAD_ALIASES: Record<string, string[]> = {
  product: ['products', 'utpaad', 'उत्पाद'],
  service: ['services', 'seva', 'sevayein', 'सेवा', 'सेवाएं', 'सेवाएँ'],
  offering: ['offerings', 'peshkash', 'पेशकश'],
  plan: ['plans', 'yojana', 'yojanayein', 'योजना', 'योजनाएं', 'योजनाएँ', 'प्लान'],
  subscription: ['subscriptions', 'sadasyata', 'सदस्यता', 'सब्सक्रिप्शन'],
  feature: ['features', 'suvidha', 'सुविधा', 'सुविधाएं', 'सुविधाएँ'],
};
const ALIAS = new Map(
  Object.entries({ ...CONCEPTS, ...BROAD_ALIASES }).flatMap(
    ([concept, words]) => words.map((word) => [word, concept]),
  ),
);
function words(value: string): string[] {
  const normalized = tokens(value);
  return [
    ...new Set(
      normalized
        .map((word) => ALIAS.get(word) ?? word)
        .filter(
          (word) =>
            word.length >= 3 && !STOP.has(word) && !REQUEST_WORDS.has(word),
        ),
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
export function asksRecommendationReason(question: string) {
  const terms = tokens(question);
  const contextWords = new Set(
    'why do did you think recommend recommended suggestion should i choose it that this is for me suitable good a fit right plan your choice ye yeh mere liye sahi achha kyun kyon hai'.split(
      ' ',
    ),
  );
  return (
    terms.every((term) => contextWords.has(term)) &&
    terms.some((term) => ['why', 'kyun', 'kyon'].includes(term)) &&
    terms.some((term) =>
      ['it', 'that', 'this', 'suggestion', 'choice', 'ye', 'yeh'].includes(
        term,
      ),
    ) &&
    terms.some((term) =>
      [
        'recommend',
        'recommended',
        'choose',
        'suitable',
        'fit',
        'right',
        'choice',
        'suggestion',
        'sahi',
        'achha',
      ].includes(term),
    )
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
  const request = contextualRequest(question);
  if (!latest.length && !request.contextual) return [];
  const broad = latest.some((term) => Object.hasOwn(BROAD_ALIASES, term));
  const eligible = articles.filter(
    (article) =>
      article.status === 'verified' &&
      (language !== 'en' || article.language === 'en'),
  );
  if (asksRecommendationReason(question)) {
    const last = history.at(-1);
    if (
      !last ||
      last.direction !== 'outbound' ||
      last.status === 'failed' ||
      !(
        last.submissionOutcome === 'accepted' ||
        (last.submissionOutcome == null &&
          ['sent', 'delivered', 'read'].includes(last.status ?? ''))
      )
    )
      return [];
    const prior = history.at(-2);
    if (
      !/\brecommend(?:ed)?\b/i.test(last.body) &&
      !(prior?.direction === 'inbound' && /\brecommend\b/i.test(prior.body))
    )
      return [];
    // Derive named plans from verified text. Stop on multiple named choices.
    const names = new Set(
      eligible.flatMap((article) =>
        [
          ...(article.title + ' ' + article.body)
            .toLowerCase()
            .matchAll(/\b([a-z][a-z0-9-]*) plan\b/g),
        ]
          .map((match) => match[1]!)
          .filter((name) => !STOP.has(name) && !REQUEST_WORDS.has(name)),
      ),
    );
    const mentioned = [...names].filter((name) =>
      tokens(last.body).includes(name),
    );
    if (
      mentioned.length !== 1 ||
      /\b(?:or|versus|instead|avoid|cannot|can't|not)\b/i.test(last.body)
    )
      return [];
    const name = mentioned[0]!;
    const evidence = eligible.filter((article) =>
      words(article.title + ' ' + article.body).includes(name),
    );
    const hasDetail = evidence.some((article) =>
      article.body
        .split(/[.!?]/)
        .some(
          (sentence) =>
            tokens(sentence).includes(name) &&
            /\b(?:costs?|includes?|provides?|offers?)\b/i.test(sentence) &&
            !/\b(?:described|see above|see below)\b/i.test(sentence),
        ),
    );
    if (!hasDetail) return [];
    return evidence
      .sort(
        (a, b) =>
          score(b, [name, 'price', 'feature']) -
            score(a, [name, 'price', 'feature']) || a.id.localeCompare(b.id),
      )
      .slice(0, 4);
  }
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
  const { contextual, residual: additionalTerms } = request;
  const newTopic =
    contextual &&
    additionalTerms.some(
      (term) =>
        !request.reference ||
        (!Object.hasOwn(BROAD_ALIASES, term) && !Object.hasOwn(CONCEPTS, term)),
    );
  if (contextual && !newTopic) {
    const recent = history
      .filter(
        (message) =>
          message.direction === 'inbound' ||
          (message.status !== 'failed' &&
            (message.submissionOutcome === 'accepted' ||
              (message.submissionOutcome == null &&
                ['sent', 'delivered', 'read'].includes(message.status ?? '')))),
      )
      .slice(-6);
    for (const [index, message] of [...recent.entries()].reverse()) {
      const terms = words(message.body);
      // Resolve specific topic terms from verified metadata or bodies. Generic
      // plan and pricing vocabulary alone cannot identify a referred subject.
      const matchedTopics = terms
        .filter(
          (term) =>
            !Object.hasOwn(BROAD_ALIASES, term) &&
            !CONCEPTS[term] &&
            !DETAIL.has(term) &&
            !COMPARISON.has(term) &&
            !/\p{N}/u.test(term),
        )
        .map((term) => {
          const named = eligible.filter((article) =>
            words(
              `${article.article_key.replaceAll('_', ' ')} ${article.title}`,
            ).includes(term),
          );
          return {
            term,
            matches: named.length
              ? named
              : eligible.filter((article) =>
                  words(article.body).includes(term),
                ),
          };
        })
        .filter(({ matches }) => matches.length > 0);
      const topicMatches = matchedTopics.map(({ matches }) => matches);
      if (topicMatches.length) {
        // Singular elaboration requires a coherent topic. Explicit plural requests
        // can use complementary articles, provided every matched topic is covered.
        const anchorTokens = tokens(message.body);
        const explicitSet = anchorTokens.some(
          (term) => COMPARISON.has(term) || SET_CONNECTORS.has(term),
        );
        const sharedTopic = eligible.some((article) =>
          topicMatches.every((matches) => matches.includes(article)),
        );
        if (!request.comparison && (explicitSet || !sharedTopic)) return [];
        if (request.comparison) {
          // Require evidence of distinct referenced terms on either side of a
          // set connector. Shared pricing and feature vocabulary cannot by
          // itself establish that two subjects are available.
          const matched = new Set(matchedTopics.map(({ term }) => term));
          const hasPair = anchorTokens.some((term, position) => {
            if (!SET_CONNECTORS.has(term) && !COMPARISON.has(term))
              return false;
            const before = words(
              anchorTokens.slice(0, position).join(' '),
            ).filter((word) => matched.has(word));
            const after = words(
              anchorTokens.slice(position + 1).join(' '),
            ).filter((word) => matched.has(word));
            return before.some((left) => after.some((right) => right !== left));
          });
          if (!hasPair) return [];
        }
        const candidates = eligible.filter((article) =>
          topicMatches.some((matches) => matches.includes(article)),
        );
        const prior =
          message.direction === 'outbound'
            ? recent
                .slice(0, index)
                .reverse()
                .find((turn) => turn.direction === 'inbound')
            : undefined;
        const rankingTerms = [
          ...new Set([
            ...terms,
            ...words(prior?.body ?? ''),
            ...additionalTerms,
          ]),
        ];
        const selected = candidates
          .map((article) => ({ article, score: score(article, rankingTerms) }))
          .sort(
            (a, b) =>
              b.score - a.score || a.article.id.localeCompare(b.article.id),
          )
          .slice(0, 4)
          .map(({ article }) => article);
        return topicMatches.every((matches) =>
          selected.some((article) => matches.includes(article)),
        )
          ? selected
          : [];
      }
      if (message.direction === 'inbound' && terms.length > 0) {
        const priorRequest = contextualRequest(message.body);
        if (
          !priorRequest.contextual ||
          priorRequest.residual.some(
            (term) =>
              !Object.hasOwn(BROAD_ALIASES, term) &&
              !Object.hasOwn(CONCEPTS, term),
          )
        )
          return [];
      }
    }
    return [];
  }
  return eligible
    .map((article) => {
      const direct = score(article, newTopic ? additionalTerms : latest);
      const context = newTopic ? 0 : score(article, [...new Set(hints)]) * 0.25;
      const overview =
        broad &&
        /\b(overview|business|general)\b/i.test(
          `${article.article_key.replaceAll('_', ' ')} ${article.title}`,
        ) &&
        direct >= 2
          ? 2
          : 0;
      return {
        article,
        direct,
        total: direct + Math.min(context, 3) + overview,
      };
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

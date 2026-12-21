import type { EngagementMemory, EngagementSnapshot } from './repository.ts';
import { disclosure } from './responses.ts';

type Kind = 'budget' | 'requirement' | 'preference';
function recallKind(query: string): Kind | undefined {
  if (
    /^(?:(?:what (?:is|was)|what's) my (?:(?:current|monthly) ){0,2}budget(?: again)?|mera (?:monthly )?budget kitna (?:tha|hai)|मेरा (?:मासिक )?बजट कितना (?:था|है))$/u.test(
      query,
    )
  )
    return 'budget';
  if (
    /^what (?:requirements? did i (?:mention|share)|features? do i need|are my requirements?)$/u.test(
      query,
    )
  )
    return 'requirement';
  if (
    /^what (?:preferences? did i (?:mention|share)|are my preferences?|do i prefer)$/u.test(
      query,
    )
  )
    return 'preference';
}

function currentEvidence(snapshot: EngagementSnapshot, kind: Kind, now: Date) {
  // At the query limit another active value may be hidden.
  if (snapshot.memories.length >= 30) return [];
  return snapshot.memories.filter(
    (row) =>
      row.kind === kind &&
      row.subject &&
      row.source_message_id &&
      row.source?.conversation_id === snapshot.conversationId &&
      row.source.customer_id === snapshot.customerId &&
      row.source.direction === 'inbound' &&
      (!row.expires_at || Date.parse(row.expires_at) > now.getTime()),
  );
}

function monthlyBudget(snapshot: EngagementSnapshot, now: Date) {
  const rows = currentEvidence(snapshot, 'budget', now);
  const row = rows[0];
  if (
    rows.length !== 1 ||
    row?.subject !== 'monthly' ||
    row.polarity !== 'positive' ||
    typeof row.value !== 'string'
  )
    return;
  // Extraction can lag behind intake. A newer budget statement in the visible
  // history makes this record uncertain until the resolver processes it.
  if (
    snapshot.recentMessages?.some(
      (message) =>
        message.direction === 'inbound' &&
        Date.parse(message.createdAt) > Date.parse(row.observed_at) &&
        message.createdAt !== snapshot.latest?.createdAt &&
        /\bbudget\b|बजट/iu.test(message.body) &&
        !recallKind(
          message.body
            .toLowerCase()
            .replace(/[?।]+$/, '')
            .trim(),
        ),
    )
  )
    return;
  const amount =
    /^(?:inr|rs\.?|₹)?\s*(\d{1,8}|\d{1,3}(?:,\d{3}){1,2})(?:\s*(?:rupees|inr|rs\.?))?(?:\s*(?:\/\s*month|per month|monthly))?$/iu
      .exec(row.value.trim())?.[1]
      ?.replaceAll(',', '');
  // The source must actually state this rupee amount as a customer budget.
  const source =
    /^(?:actually,?\s+)?(?:my\s+(?:monthly\s+)?budget\s+is\s+(?:now\s+)?|mera\s+(?:monthly\s+)?budget\s+|मेरा\s+(?:मासिक\s+)?बजट\s+)(?:(?:inr|rs\.?|₹)\s*([\d,]+)|([\d,]+)\s*(?:rupees|inr|rs\.?|rupaye|रुपये))(?:\s+(?:per month|monthly|hai|है))?[.!।]?$/iu.exec(
      row.source?.body?.trim() ?? '',
    );
  const stated = source?.[1] ?? source?.[2];
  if (
    amount &&
    stated &&
    /^(?:\d{1,8}|\d{1,3}(?:,\d{3}){1,2})$/.test(stated) &&
    /monthly|per month|मासिक/iu.test(source![0]) &&
    stated.replaceAll(',', '') === amount
  )
    return amount;
}

// Echo only source-backed feature/channel noun phrases. Other stored prose may
// contain instructions, personal details, claims or a withdrawal.
const descriptors = new Set(
  'basic advanced standard priority reporting analytics automated reports email phone support dashboard access english hindi hinglish whatsapp calls messages contact and'.split(
    ' ',
  ),
);

function descriptor(row: EngagementMemory) {
  if (row.polarity !== 'positive' || typeof row.value !== 'string') return;
  const value = row.value.trim().toLowerCase();
  const source = row.source?.body
    ?.trim()
    .toLowerCase()
    .match(/^i (?:mainly |also )?(?:need|want|prefer) ([a-z ,]+)[.!]?$/)?.[1];
  if (!source || !value || value.length > 80) return;
  const sourceWords = source.replaceAll(',', ' ').split(/\s+/);
  if (!sourceWords.every((word) => descriptors.has(word))) return;
  if ((' ' + sourceWords.join(' ') + ' ').includes(' ' + value + ' '))
    return value;
}

export function recommendationMemory(snapshot: EngagementSnapshot, now: Date) {
  const amount = monthlyBudget(snapshot, now);
  const rows = [
    ...(amount ? currentEvidence(snapshot, 'budget', now) : []),
    ...currentEvidence(snapshot, 'requirement', now).filter((row) =>
      descriptor(row),
    ),
  ];
  const memory = rows.slice(0, 8).map((row) => ({
    kind: row.kind,
    value: row.value as string,
    subject: row.subject!,
    polarity: row.polarity!,
    sourceMessageId: row.source_message_id!,
  }));
  return { amount, memory };
}

export function memoryRecall(snapshot: EngagementSnapshot, now: Date) {
  const query =
    snapshot.latest?.body
      .normalize('NFKC')
      .trim()
      .toLowerCase()
      .replace(/[?।]+$/, '')
      .trim() ?? '';
  const kind = recallKind(query);
  if (!kind) return;
  const language = /\p{Script=Devanagari}/u.test(query)
    ? 'hi'
    : query.startsWith('mera ')
      ? 'hinglish'
      : 'en';
  let answer: string | undefined;
  if (kind === 'budget') {
    const amount = monthlyBudget(snapshot, now);
    if (amount)
      answer = {
        en: 'You said your monthly budget is INR ' + amount + '.',
        hi: 'आपने अपना मासिक बजट ' + amount + ' रुपये बताया था।',
        hinglish: 'Aapne apna monthly budget ' + amount + ' rupees bataya tha.',
      }[language];
  } else {
    const rows = currentEvidence(snapshot, kind, now);
    const values = rows.map(descriptor);
    if (
      rows.length &&
      rows.length <= 5 &&
      new Set(rows.map((row) => row.subject)).size === rows.length &&
      values.every((value) => value !== undefined)
    ) {
      answer = 'You mentioned ' + [...new Set(values)].sort().join(', ') + '.';
    }
  }
  const clarify =
    kind === 'budget'
      ? {
          en: 'Could you confirm your current monthly budget?',
          hi: 'कृपया अपना वर्तमान मासिक बजट बताएं।',
          hinglish: 'Apna current monthly budget bata sakte hain?',
        }[language]
      : 'Could you confirm your current ' +
        (kind === 'requirement' ? 'requirements' : 'preferences') +
        '?';
  return {
    action: answer ? ('reply' as const) : ('clarify' as const),
    proposedText: disclosure[language] + (answer ?? clarify),
    reasonCodes: [
      answer ? 'CUSTOMER_MEMORY_RECALL' : 'CUSTOMER_MEMORY_UNCLEAR',
    ],
  };
}

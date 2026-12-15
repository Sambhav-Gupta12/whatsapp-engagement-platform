export type CommunicationRestriction =
  'global_opt_out' | 'marketing_opt_out' | 'marketing_hold' | null;

function normalize(value: string) {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('und')
    .replace(/[‘’]/gu, "'")
    .replace(/[.,!;:?？।]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

/** Deliberately narrow patterns: an unrecognized request is left for staff review. */
export function classifyCommunicationRestriction(
  body: string,
): CommunicationRestriction {
  const raw = body.trim();
  const text = normalize(raw);
  if (!text || text.length > 300) return null;
  // Questions, quotation and reported speech do not constitute instructions to us.
  if (
    (/[?？]/u.test(raw) && !/^can you (reduce|limit)\b/u.test(text)) ||
    /^(how|what|why|when|where|is|does)\b/u.test(text) ||
    /^do (?!not\b)/u.test(text) ||
    /^["'“”‘’]/u.test(raw) ||
    /\b(my colleague|my friend|someone|they said|he said|she said)\b/u.test(
      text,
    ) ||
    /\b(don't|do not|never) stop (sending|messaging|contacting)\b/u.test(text)
  )
    return null;

  if (
    /^(stop|unsubscribe|opt out)$/u.test(text) ||
    /^(please )?stop (sending )?(me )?(any more |more )?(messages|texts|whatsapp messages)( to me)?( again)?$/u.test(
      text,
    ) ||
    /^(please )?stop messaging me( again| anymore| any more)?$/u.test(text) ||
    /^(please )?(do not|don't) (contact|message|text) me( again| anymore| any more)?$/u.test(
      text,
    ) ||
    /^(please )?(do not|don't) send me (any more|more) (messages|texts|whatsapp messages)$/u.test(
      text,
    ) ||
    /^mujhe (message|messages|msg|whatsapp message) mat (bhejo|bhejiye|bhejna)$/u.test(
      text,
    ) ||
    /^mujhe dobara (contact|message) mat (karna|karo|kijiye)$/u.test(text) ||
    /^मुझे (मैसेज|संदेश) मत (भेजिए|भेजो|भेजना)$/u.test(text) ||
    /^मुझे दोबारा संपर्क मत (करना|करें|करो)$/u.test(text)
  )
    return 'global_opt_out';

  if (
    /^(please )?stop sending (me )?(promotional offers|promotions|marketing messages|advertisements|ads)$/u.test(
      text,
    ) ||
    /^i (do not|don't) want (any )?(marketing messages|promotional offers|promotions|ads|advertisements)$/u.test(
      text,
    ) ||
    /^mujhe (promotional|marketing|promotion) (messages|message|offers) mat (bhejo|bhejiye|bhejna)$/u.test(
      text,
    ) ||
    /^मुझे (प्रचार वाले संदेश|प्रचार के संदेश|मार्केटिंग संदेश) मत (भेजिए|भेजो|भेजना)$/u.test(
      text,
    )
  )
    return 'marketing_opt_out';

  if (
    /^(please )?(stop|reduce) (sending )?(me )?(so many |too many )?(messages|updates|promotions|offers)$/u.test(
      text,
    ) ||
    /^(too many|so many) (messages|promotions|offers)$/u.test(text) ||
    /^can you (reduce|limit) (the )?(messages|promotions|offers)( you send me)?$/u.test(
      text,
    )
  )
    return 'marketing_hold';

  return null;
}

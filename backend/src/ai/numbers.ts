// Compare complete numeric tokens. A comma is a grouping separator only when
// the entire token uses groups of three; decimal precision remains significant.
function tokens(text: string): string[] {
  return text.match(/[\p{N}]+(?:[.,][\p{N}]+)*/gu) ?? [];
}

function canonical(token: string): string {
  const digits = token.replace(/[\p{N}]/gu, (digit) => {
    const point = digit.codePointAt(0)!;
    if (point >= 0x966 && point <= 0x96f) return String(point - 0x966);
    return digit;
  });
  return /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(digits)
    ? digits.replaceAll(',', '')
    : digits;
}

// A persisted amount can authorize exactly one self-contained disclosure.
function isMemoryBudget(reply: string, index: number, amount?: string) {
  if (!amount || !/^\d{1,8}$/.test(amount)) return false;
  const prefix = 'Your stated monthly budget is INR ';
  return (
    index === prefix.length &&
    reply.startsWith(prefix + amount + '.') &&
    (reply.length === prefix.length + amount.length + 1 ||
      /\s/u.test(reply[prefix.length + amount.length + 1]!))
  );
}

// Preserve the plan/price association when the verified evidence names it
// explicitly. Token membership alone would allow swapping two listed prices.
export function hasMismatchedPlanPrice(reply: string, articleBodies: string[]) {
  const statement =
    /\b([a-z][\w-]*)(?:\s+(?:plan|subscription))?\s+(?:costs?|is(?:\s+priced\s+at)?)\s+(?:inr\s*|₹\s*)(\d+(?:[.,]\d+)*)/gi;
  const prices = new Map<string, Set<string>>();
  for (const body of articleBodies) {
    for (const match of body.matchAll(statement)) {
      const name = match[1]!.toLowerCase();
      const amounts = prices.get(name) ?? new Set<string>();
      amounts.add(canonical(match[2]!));
      prices.set(name, amounts);
    }
  }
  return [...reply.matchAll(statement)].some((match) => {
    const supported = prices.get(match[1]!.toLowerCase());
    return supported && !supported.has(canonical(match[2]!));
  });
}

export function hasUnsupportedNumber(
  reply: string,
  articleEvidence: string,
  latestCustomerMessage = '',
  monthlyBudget?: string,
): boolean {
  const articleNumbers = new Set(tokens(articleEvidence).map(canonical));
  const customerNumbers = new Set(tokens(latestCustomerMessage).map(canonical));
  const matches = reply.matchAll(/[\p{N}]+(?:[.,][\p{N}]+)*/gu);
  for (const match of matches) {
    const number = canonical(match[0]);
    if (isMemoryBudget(reply, match.index, monthlyBudget)) continue;
    if (articleNumbers.has(number)) continue;
    const prefix = reply.slice(Math.max(0, match.index - 30), match.index);
    const suffix = reply.slice(
      match.index + match[0].length,
      match.index + match[0].length + 16,
    );
    const attributedBudget =
      /(?:your|aapka|aapki|आपका|आपकी|आपके)\s+(?:monthly\s+|मासिक\s+)?(?:budget|बजट)\s*(?:of|is|hai|है|around|लगभग)?\s*$/iu.test(
        prefix,
      ) ||
      (/(?:your|aapka|aapki|आपका|आपकी|आपके)\s*$/iu.test(prefix) &&
        /^(?:\s*(?:rs|₹|rupees))?\s*(?:monthly\s+|मासिक\s+)?(?:budget|बजट)/iu.test(
          suffix,
        ));
    if (customerNumbers.has(number) && attributedBudget) continue;
    return true;
  }
  return false;
}

export function traceNumericGrounding(
  reply: string,
  articleEvidence: string,
  latestCustomerMessage = '',
  monthlyBudget?: string,
) {
  const articleNumbers = new Set(tokens(articleEvidence).map(canonical));
  const customerNumbers = new Set(tokens(latestCustomerMessage).map(canonical));
  const replyNumbers: Array<{
    raw: string;
    normalized: string;
    source: string;
  }> = [];
  let rejected: { raw: string; normalized: string; reason: string } | null =
    null;
  const matches = reply.matchAll(/[\p{N}]+(?:[.,][\p{N}]+)*/gu);
  for (const match of matches) {
    const number = canonical(match[0]);
    if (isMemoryBudget(reply, match.index, monthlyBudget)) {
      replyNumbers.push({ raw: match[0], normalized: number, source: 'current_customer_memory' });
      continue;
    }
    if (articleNumbers.has(number)) {
      replyNumbers.push({
        raw: match[0],
        normalized: number,
        source: 'cited_article',
      });
      continue;
    }
    const prefix = reply.slice(Math.max(0, match.index - 30), match.index);
    const suffix = reply.slice(
      match.index + match[0].length,
      match.index + match[0].length + 16,
    );
    const attributedBudget =
      /(?:your|aapka|aapki|आपका|आपकी|आपके)\s+(?:monthly\s+|मासिक\s+)?(?:budget|बजट)\s*(?:of|is|hai|है|around|लगभग)?\s*$/iu.test(
        prefix,
      ) ||
      (/(?:your|aapka|aapki|आपका|आपकी|आपके)\s*$/iu.test(prefix) &&
        /^(?:\s*(?:rs|₹|rupees))?\s*(?:monthly\s+|मासिक\s+)?(?:budget|बजट)/iu.test(
          suffix,
        ));
    if (customerNumbers.has(number) && attributedBudget) {
      replyNumbers.push({
        raw: match[0],
        normalized: number,
        source: 'attributed_customer_budget',
      });
      continue;
    }
    replyNumbers.push({
      raw: match[0],
      normalized: number,
      source: 'unsupported',
    });
    rejected ??= {
      raw: match[0],
      normalized: number,
      reason: customerNumbers.has(number)
        ? 'customer_number_not_attributed_as_budget'
        : 'absent_from_cited_verified_article',
    };
  }
  return {
    replyNumbers,
    articleNumbers: tokens(articleEvidence).map((raw) => ({
      raw,
      normalized: canonical(raw),
    })),
    customerNumbers: tokens(latestCustomerMessage).map((raw) => ({
      raw,
      normalized: canonical(raw),
    })),
    rejected,
  };
}

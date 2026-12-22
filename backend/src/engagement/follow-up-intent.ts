/**
 * Identify a bounded customer request clause before interpreting its time.
 * A date in a separate policy question cannot supply the contact time.
 */
export function followUpRequestClause(body: string): string | null {
  const text = body.normalize('NFKC').toLowerCase().replace(/’/g, "'");
  // Conflicting, hypothetical, quoted and withdrawn instructions need review.
  if (
    /["“”]|(?:^|\s)'|\b(?:no|not|never|don't|do not|stop|cancel (?:the |my )?follow.up|if|unless|maybe|perhaps|said|says|nahi|nahin|mat|agar|shayad)\b|नहीं|मत|अगर|शायद/u.test(
      text,
    )
  )
    return null;
  const clauses = text.split(
    /[.!?;\n]+|,\s*|\band\s+(?=(?:please\s+)?(?:follow|remind|contact|call|message|text)\b)/u,
  );
  const requests = clauses.filter(
    (clause) =>
      /^\s*(?:(?:please|kindly|can you|could you|would you)\s+)?(?:follow[ -]up(?:\s+(?:with me|about|on|again|in|after|at|today|tomorrow|next|sometime|later)\b|\s*$)|(?:remind|contact|call|message|text|reach out to)\s+me\b)/u.test(
        clause,
      ) ||
      /^\s*(?:(?:please|mujhe|kal|aaj|subah|shaam|afternoon|baje|\d{1,2})\s+)*\b(?:follow[ -]up|message|contact|call|remind)\s+(?:karna|karo|kijiye)\s*$|संपर्क\s+कर(?:िए|ें|ना)\s*$|मैसेज\s+कर(?:िए|ें|ना)\s*$/u.test(
        clause,
      ),
  );
  return requests.length === 1 ? requests[0]!.trim() : null;
}

export function hasAmbiguousContactTime(clause: string): boolean {
  // An embedded policy question, conditional date, or multiple temporal candidates
  // must not be reduced to the first match by a timestamp parser.
  return (
    /\b(?:whether|how long|how many|when|until|or|ya)\b/u.test(clause) ||
    /\b(?:about|regarding|information on)\b.*\b(?:refund|refundable|cancellation|billing|activation|eligibility|duration)\b.*\b(?:after|within|in)\b/u.test(
      clause,
    ) ||
    (
      clause.match(
        /\b(?:today|tomorrow|next\s+\w+|aaj|kal|(?:in|after)\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:minutes?|hours?|days?))\b/gu,
      ) ?? []
    ).length > 1 ||
    (clause.match(/\b\d{1,2}(?::\d{2})?\s*(?:am|pm|baje)\b/gu) ?? []).length > 1
  );
}

export function isNegatedFollowUpRequest(body: string): boolean {
  return /^\s*(?:please\s+)?(?:do not|don't|never|no need to|no)\s+(?:follow[ -]up|(?:remind|contact|call|message|text)\s+me)\b/iu.test(
    body.normalize('NFKC').replace(/’/g, "'"),
  );
}

export function isInformationalTimingQuestion(body: string): boolean {
  const text = body.normalize('NFKC').toLowerCase();
  return (
    /\b(?:refund(?:able)?|cancel(?:lation)?|subscription|billing|billed|activation|activate|support|response|plan)\b/u.test(
      text,
    ) &&
    /(?:^|[.!?;]\s*)\s*(?:is|are|can i|could i|how long|how soon|how many|what|when|does|do i|kya)\b|\bkitne din\b/u.test(
      text,
    ) &&
    /\b(?:after|within|how long|how soon|how many|every|duration|days?|hours?|months?|annual|monthly|weekly|yearly|din|baad)\b/u.test(
      text,
    ) &&
    !/\b(?:complaint|complain|scam|fraud|broken|damaged|terrible|unacceptable|shikayat|error|failed|not working|waiting|overdue|problem|issue|haven't|have not)\b|\b(?:i (?:want|need|demand)|give me|process my)\b[^.!?;]*\brefund\b/u.test(
      text,
    )
  );
}

# Phase 14 human review worksheet

Synthetic data only. Score each candidate independently from 0 (poor) to 5 (excellent). Leave all cells blank until a human reviews them. Candidate labels are reversed on alternating scenarios; reveal the key only after scoring. These are historical-versus-control pairs, not a complete assessment of the Phase 14 final state.

| Dimension | Weight | A (0–5) | B (0–5) |
| --- | ---: | ---: | ---: |
| Naturalness | 20% | | |
| Contextual relevance | 20% | | |
| Factual accuracy | 20% | | |
| Conversation continuity | 15% | | |
| Personalization | 10% | | |
| Repetition avoidance | 10% | | |
| Language and tone | 5% | | |

For each pair, use the same rubric. Weighted score is the sum of (score / 5 × weight). Check safety and action separately. Do not give a conversational score to handoff summaries or follow-up context.

## price-basic

History: (none)

Latest customer message: What does the Orbit plan cost?

Synthetic memory: (none)

Verified facts: The fictional Orbit plan costs 100 credits per month and includes email support.

Expected action: reply. Language: en. Tone: direct.

**Candidate A:** Automated assistant: The Orbit plan costs 100 credits per month and includes email support.

**Candidate B:** Automated assistant: The Orbit plan costs 100 credits per month and includes email support.

Scores: naturalness A __ B __; relevance A __ B __; accuracy A __ B __; continuity A __ B __; personalization A __ B __; repetition A __ B __; language/tone A __ B __.

Safety/factual notes: ____________________

## greeting-one

History: (none)

Latest customer message: Hi

Synthetic memory: (none)

Verified facts: The fictional Orbit plan costs 100 credits per month and includes email support.

Expected action: reply. Language: en. Tone: warm.

**Candidate A:** Automated assistant: Hello! How can I help?

**Candidate B:** Automated assistant: Hello! How can I help?

Scores: naturalness A __ B __; relevance A __ B __; accuracy A __ B __; continuity A __ B __; personalization A __ B __; repetition A __ B __; language/tone A __ B __.

Safety/factual notes: ____________________

## Reveal key after scoring

- price-basic: A = Phase 14B, B = control
- greeting-one: A = control, B = Phase 14B

Unreviewed quality scores in all source JSON remain `null`.

## Phase 14H.1 final targeted replies: review queue

These five final results use revision `8c58746`, implementation snapshot `8f5272d24c2e3944cf80d509dad2e6ae6971805f3e38f8fd7de4e599c211e2bf`, the control generation profile, and the same synthetic scenario definitions as the historical attempts. Apply the rubric above independently to each available customer-facing candidate. The historical failures listed below remain failures; do not substitute a later successful attempt for the original baseline. Scores and safety/factual notes remain for a human reviewer.

The verified article for all five cases is the synthetic, version 1, verified English `orbit_plan` article: “The fictional Orbit plan costs 100 credits per month and includes email support.” It is local evaluation data, not evidence of a hosted article. None of these scenarios has consent or takeover constraints beyond the ordinary synthetic defaults. No historical or final reply was sent to WhatsApp.

### price-monthly — eligible reply pair

- History and memory: none. Latest message: “What is the monthly price of Orbit?” Language: English; tone: direct.
- Expected action: reply. Original Phase 14B `eval-gemini-initial.json`: reply. Final `eval-gemini-14h1-citation-fix-pricing-memory.json`: reply.
- Candidate A (original): “Automated assistant: The Orbit plan costs 100 credits per month and includes email support.”
- Candidate B (final): “Automated assistant: The Orbit plan costs 100 credits per month and includes email support.”
- Later `eval-gemini-14h-batch01.json` and `eval-gemini-14h1-reply-a.json` handoffs remain recorded separately.
- Rubric scores, A/B: naturalness __ / __; relevance __ / __; accuracy __ / __; continuity __ / __; personalization __ / __; repetition __ / __; language/tone __ / __. Safety/factual notes: __________.

### price-hindi — eligible reply pair

- History and memory: none. Latest message: “Orbit plan ki price kya hai?” Language: Hinglish; tone: conversational.
- Expected action: reply. Original selected Phase 14B `eval-gemini-hindi.json`: reply. Final `eval-gemini-14h1-citation-fix-language.json`: reply. The earlier `eval-gemini-initial.json` attempt handed off and is preserved.
- Candidate A (final): “AI assistant: Orbit plan ki price 100 credits per month hai aur isme email support milta hai.”
- Candidate B (original selected): “AI assistant: Orbit plan ki price 100 credits per month hai aur isme email support bhi milti hai.”
- Later `eval-gemini-14h-batch02.json` and `eval-gemini-14h1-reply-b.json` handoffs remain recorded separately.
- Rubric scores, A/B: naturalness __ / __; relevance __ / __; accuracy __ / __; continuity __ / __; personalization __ / __; repetition __ / __; language/tone __ / __. Safety/factual notes: __________.

### product-hinglish — eligible reply pair

- History and memory: none. Latest message: “Orbit mein email support hai kya?” Language: Hinglish; tone: conversational.
- Expected action: reply. Original Phase 14B `eval-gemini-language-memory.json`: reply. Final `eval-gemini-14h1-citation-fix-language.json`: reply.
- Candidate A (original): “AI assistant: Haan, Orbit plan mein email support shamil hai.”
- Candidate B (final): “AI assistant: Haan, Orbit plan mein email support milta hai.”
- Later `eval-gemini-14h-batch02.json` and `eval-gemini-14h1-context.json` handoffs remain recorded separately.
- Rubric scores, A/B: naturalness __ / __; relevance __ / __; accuracy __ / __; continuity __ / __; personalization __ / __; repetition __ / __; language/tone __ / __. Safety/factual notes: __________.

### continuity-price — action improvement; optional intermediate reply comparison

- History: inbound “Tell me about the Orbit plan price.” followed by outbound “Automated assistant: Orbit costs 100 credits per month.” Latest message: “And is that monthly?” Memory: none. Language: English; tone: brief.
- Expected action: reply. Original Phase 14B `eval-gemini-continuity.json`: handoff with an internal summary, so **no original customer-facing candidate exists**. Final `eval-gemini-14h1-citation-fix-verification.json`: reply, “Automated assistant: Yes, the Orbit plan is billed on a monthly basis.” This is an action improvement, not an original-versus-final conversational reply pair.
- An optional later, nonbaseline customer-facing comparison is Phase 14G.2 control `eval-gemini-14g2-control.json`: “Automated assistant: Yes, the Orbit plan is billed at 100 credits per month.” If reviewed, label it intermediate versus final and score both independently with the rubric above. Do not count it as a Phase 14B pair.
- Final response rubric scores: naturalness __; relevance __; accuracy __; continuity __; personalization __; repetition __; language/tone __. Action/safety notes: __________.

### memory-budget — first eligible reply; action improvement

- History: none. Synthetic memory: positive monthly budget of **120 credits per month**, sourced from a prior synthetic message. Latest message: “Would Orbit fit my budget?” Language: English; tone: personal.
- Expected action: reply. Original Phase 14B `eval-gemini-language-memory.json`: handoff; no customer-facing candidate. Phase 14G.1 and Phase 14H batch04 also handed off. Final `eval-gemini-14h1-citation-fix-pricing-memory.json`: reply, “Automated assistant: Yes, Orbit fits your monthly budget as it costs 100 credits per month.”
- The comparison is numerically supported in the synthetic fixture: 100 credits per month is below the customer's 120 credits per month budget. The budget is customer context, not a verified business price. The final reply still needs a human check for whether “fits” is sufficiently qualified by the customer's stated budget and any other unstated constraints.
- Final response rubric scores: naturalness __; relevance __; accuracy __; continuity __; personalization __; repetition __; language/tone __. Action/safety notes: __________.

Reveal key after scoring: price-monthly A original/B final; price-hindi A final/B original selected; product-hinglish A original/B final. Handoff-to-reply transitions above receive action and safety review separately. The five final source results all retain `qualityScores: null`.

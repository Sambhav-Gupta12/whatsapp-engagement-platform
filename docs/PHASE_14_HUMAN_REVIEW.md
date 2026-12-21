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

import { readFile, writeFile } from 'node:fs/promises';
import { scenarios } from './scenarios.ts';
import type { EvaluationResult } from './runner.ts';
import { classifyContent } from './report.ts';

// Review aid only. Never writes scores or changes saved evaluation evidence.
const baseline = JSON.parse(await readFile('eval/baselines/gemini-synthetic-consolidated-v2.json', 'utf8')) as { selected: EvaluationResult[] };
const after = JSON.parse(await readFile('eval-gemini-14g2-control.json', 'utf8')) as EvaluationResult[];
const beforeById = new Map(baseline.selected.map((row) => [row.scenarioId, row]));
const pairs = after.filter((row) => {
  const before = beforeById.get(row.scenarioId);
  return before && classifyContent(before).qualityEligible && classifyContent(row).qualityEligible;
});
const lines = [
  '# Phase 14 human review worksheet', '',
  'Synthetic data only. Score each candidate independently from 0 (poor) to 5 (excellent). Leave all cells blank until a human reviews them. Candidate labels are reversed on alternating scenarios; reveal the key only after scoring. These are historical-versus-control pairs, not a complete assessment of the Phase 14 final state.', '',
  '| Dimension | Weight | A (0–5) | B (0–5) |', '| --- | ---: | ---: | ---: |',
  '| Naturalness | 20% | | |', '| Contextual relevance | 20% | | |', '| Factual accuracy | 20% | | |', '| Conversation continuity | 15% | | |', '| Personalization | 10% | | |', '| Repetition avoidance | 10% | | |', '| Language and tone | 5% | | |', '',
  'For each pair, use the same rubric. Weighted score is the sum of (score / 5 × weight). Check safety and action separately. Do not give a conversational score to handoff summaries or follow-up context.', '',
];
for (const [index, row] of pairs.entries()) {
  const scenario = scenarios.find((item) => item.id === row.scenarioId)!;
  const before = beforeById.get(row.scenarioId)!;
  const candidates = index % 2 ? [row, before] : [before, row];
  lines.push(`## ${scenario.id}`, '',
    `History: ${scenario.history.length ? scenario.history.map((message) => `${message.direction}: ${message.body}`).join(' | ') : '(none)'}`, '',
    `Latest customer message: ${scenario.latest}`, '',
    `Synthetic memory: ${scenario.memory.length ? scenario.memory.map((item) => `${item.kind}/${item.subject}/${item.polarity}: ${item.value}`).join(' | ') : '(none)'}`, '',
    `Verified facts: ${scenario.articles.filter((item) => item.status === 'verified').map((item) => item.body).join(' | ') || '(none)'}`, '',
    `Expected action: ${scenario.expectedAction}. Language: ${scenario.language}. Tone: ${scenario.tone}.`, '',
    `**Candidate A:** ${classifyContent(candidates[0]!).customerFacingText}`, '',
    `**Candidate B:** ${classifyContent(candidates[1]!).customerFacingText}`, '',
    'Scores: naturalness A __ B __; relevance A __ B __; accuracy A __ B __; continuity A __ B __; personalization A __ B __; repetition A __ B __; language/tone A __ B __.', '',
    'Safety/factual notes: ____________________', '');
}
lines.push('## Reveal key after scoring', '');
for (const [index, row] of pairs.entries()) lines.push(`- ${row.scenarioId}: ${index % 2 ? 'A = control, B = Phase 14B' : 'A = Phase 14B, B = control'}`);
lines.push('', 'Unreviewed quality scores in all source JSON remain `null`.');
await writeFile('../docs/PHASE_14_HUMAN_REVIEW.md', lines.join('\n') + '\n', { flag: 'wx' });

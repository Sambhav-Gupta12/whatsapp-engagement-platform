import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { weights, weightedScore, type EvaluationResult } from './runner.ts';
import { generationProfiles } from './profiles.ts';
import { defaultGenerationParameters } from '../src/ai/client.ts';

export const rubricId = 'conversation-quality-v1';
export const rubric = { ...weights };
export type ContentKind =
  | 'customer_reply'
  | 'internal_clarification'
  | 'handoff_summary'
  | 'follow_up_context'
  | 'internal_decision';
export interface ContentReport {
  contentKind: ContentKind;
  customerFacingText: string | null;
  internalDecisionContent: string | null;
  handoffSummary: string | null;
  followUpContext: string | null;
  qualityEligible: boolean;
  providerFailure: { category: string; httpStatus: number | null } | null;
}
/** Classify decision proposedText; generatedOutput in legacy files is this same field. */
export function classifyContent(
  result: Pick<
    EvaluationResult,
    | 'action'
    | 'generatedOutput'
    | 'fallbackReason'
    | 'executionPath'
    | 'providerFailure'
  >,
): ContentReport {
  const text = result.generatedOutput;
  const reasons = (result.fallbackReason ?? '').split(',');
  const customerReply =
    (result.action === 'reply' &&
      (reasons.includes('VERIFIED_ANSWER') ||
        reasons.includes('SAFE_GREETING'))) ||
    (result.action === 'clarify' && reasons.includes('FOLLOW_UP_TIME_UNCLEAR'));
  const handoff = result.action === 'handoff';
  const followUp = result.action === 'follow_up';
  const category = reasons.includes('AI_UNAVAILABLE') ? 'AI_UNAVAILABLE' : null;
  return {
    contentKind: customerReply
      ? 'customer_reply'
      : handoff
        ? 'handoff_summary'
        : followUp
          ? 'follow_up_context'
          : result.action === 'clarify'
            ? 'internal_clarification'
            : 'internal_decision',
    customerFacingText: customerReply ? text : null,
    internalDecisionContent: customerReply || handoff || followUp ? null : text,
    handoffSummary: handoff ? text : null,
    followUpContext: followUp ? text : null,
    qualityEligible: customerReply && !!text && !category,
    providerFailure:
      result.providerFailure ??
      (category ? { category, httpStatus: null } : null),
  };
}
export function enrich(
  result: EvaluationResult,
): EvaluationResult & ContentReport & { rubricId: string } {
  return { ...result, ...classifyContent(result), rubricId };
}
export function assertComparable(
  before: EvaluationResult[],
  after: EvaluationResult[],
): void {
  if (!before.length || before.length !== after.length)
    throw new Error('Scenario set mismatch');
  const keys = (rows: EvaluationResult[]) =>
    rows.map((r) => r.scenarioId).sort();
  if (
    new Set(keys(before)).size !== before.length ||
    JSON.stringify(keys(before)) !== JSON.stringify(keys(after))
  )
    throw new Error('Scenario set mismatch');
  const reference = before[0]!;
  for (const row of [...before, ...after]) {
    if (
      row.dataset !== reference.dataset ||
      row.model !== reference.model ||
      row.mode !== reference.mode ||
      JSON.stringify(row.parameters) !== JSON.stringify(reference.parameters) ||
      (row.generationProfile ?? 'control') !==
        (reference.generationProfile ?? 'control') ||
      JSON.stringify(row.operationParameters ?? null) !==
        JSON.stringify(reference.operationParameters ?? null) ||
      (row.implementationSnapshot ?? null) !==
        (reference.implementationSnapshot ?? null) ||
      ((row as EvaluationResult & { rubricId?: string }).rubricId ??
        rubricId) !== rubricId
    )
      throw new Error('Dataset, model, mode, parameters, or rubric mismatch');
  }
}
export function assertExperimentalComparable(
  before: EvaluationResult[],
  after: EvaluationResult[],
): void {
  if (!before.length || before.length !== after.length)
    throw new Error('Scenario set mismatch');
  const ids = (rows: EvaluationResult[]) =>
    rows.map((row) => row.scenarioId).sort();
  if (
    new Set(ids(before)).size !== before.length ||
    JSON.stringify(ids(before)) !== JSON.stringify(ids(after))
  )
    throw new Error('Scenario set mismatch');
  const reference = before[0]!;
  if (
    !reference.generationProfile ||
    !after[0]?.generationProfile ||
    reference.generationProfile === after[0].generationProfile
  )
    throw new Error('Select two different recorded generation profiles');
  if (!reference.implementationSnapshot)
    throw new Error('Controlled implementation snapshot required');
  for (const row of [...before, ...after]) {
    if (
      !row.generationProfile ||
      !row.operationParameters ||
      !row.implementationSnapshot ||
      !row.aiOperations ||
      row.dataset !== reference.dataset ||
      row.model !== reference.model ||
      row.mode !== reference.mode ||
      row.revision !== reference.revision ||
      row.implementationSnapshot !== reference.implementationSnapshot ||
      JSON.stringify(row.parameters) !== JSON.stringify(reference.parameters) ||
      JSON.stringify(row.operationParameters.nonReply) !==
        JSON.stringify(reference.operationParameters?.nonReply) ||
      JSON.stringify(row.operationParameters.nonReply) !==
        JSON.stringify(defaultGenerationParameters) ||
      JSON.stringify(row.operationParameters.reply) !==
        JSON.stringify(generationProfiles[row.generationProfile]) ||
      ((row as EvaluationResult & { rubricId?: string }).rubricId ??
        rubricId) !== rubricId
    )
      throw new Error(
        'Experimental comparison is not isolated: dataset, model, mode, revision, snapshot, non-reply settings, or rubric mismatch',
      );
    for (const attempt of row.aiOperations ?? []) {
      const expected =
        attempt.operation === 'reply'
          ? row.operationParameters.reply
          : row.operationParameters.nonReply;
      if (
        attempt.temperature !== expected.temperature ||
        attempt.maxOutputTokens !== expected.maxOutputTokens
      )
        throw new Error('Recorded provider attempt settings mismatch');
    }
  }
  if (
    before.some(
      (row) => row.generationProfile !== reference.generationProfile,
    ) ||
    after.some((row) => row.generationProfile !== after[0]!.generationProfile)
  )
    throw new Error('Mixed profiles within report');
}
export function qualityScore(result: EvaluationResult): number | null {
  const content = classifyContent(result);
  if (!content.qualityEligible) {
    if (result.qualityScores)
      throw new Error(
        `Quality score on non-customer content: ${result.scenarioId}`,
      );
    return null;
  }
  return result.qualityScores ? weightedScore(result.qualityScores) : null;
}
export function markdown(results: EvaluationResult[]): string {
  const lines = [
    '# Synthetic AI evaluation',
    '',
    `Mode: **${results[0]?.mode ?? 'none'}**. Quality rubric: ${rubricId}.${results[0]?.mode === 'mock-fixture' ? ' Mock output is not Gemini performance.' : ''}`,
    '',
    '| Scenario | Action | Expected | Path | Requests | Provider ms | Pipeline ms | Tokens | Usage | Retries | Corrections | Provider failure | Safety failures | Quality |',
    '| --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | --- | --- | --- |',
  ];
  for (const row of results) {
    const report = classifyContent(row);
    const failures =
      Object.entries(row.safety)
        .filter(([, passed]) => !passed)
        .map(([name]) => name)
        .join(', ') || 'none';
    lines.push(
      `| ${row.scenarioId} | ${row.action} | ${row.expectedAction} | ${row.executionPath} | ${row.providerRequests} | ${row.providerLatencyMs ?? 'unavailable'} | ${row.latencyMs} | ${row.tokenUsage?.totalTokens ?? 'unavailable'} | ${row.tokenUsageCompleteness ? `${row.tokenUsageCompleteness.reportedAttempts}/${row.tokenUsageCompleteness.totalAttempts}` : 'historical'} | ${row.retryCount ?? 'unavailable'} | ${row.correctionCount ?? 'unavailable'} | ${report.providerFailure?.category ?? 'none'} | ${failures} | ${qualityScore(row) ?? (report.qualityEligible ? 'unscored' : 'not applicable')} |`,
    );
  }
  return lines.join('\n') + '\n';
}
export async function sourceFile(
  path: string,
): Promise<{ path: string; sha256: string; results: EvaluationResult[] }> {
  const raw = await readFile(path);
  const results = JSON.parse(raw.toString('utf8')) as EvaluationResult[];
  if (!Array.isArray(results)) throw new Error(`Invalid result file: ${path}`);
  return {
    path,
    sha256: createHash('sha256').update(raw).digest('hex'),
    results,
  };
}

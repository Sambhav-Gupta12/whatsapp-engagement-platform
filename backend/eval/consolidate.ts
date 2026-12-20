import { execFileSync } from 'node:child_process';
import { sourceFile, enrich, rubric, rubricId, markdown } from './report.ts';
import type { EvaluationResult } from './runner.ts';

export const sourcePaths = [
  'eval-gemini-smoke.json',
  'eval-gemini-initial.json',
  'eval-gemini-hindi.json',
  'eval-gemini-continuity.json',
  'eval-gemini-followup.json',
  'eval-gemini-repetition.json',
  'eval-gemini-language-memory.json',
] as const;
export const selections = [
  { scenarioId: 'price-basic', source: 'eval-gemini-initial.json' },
  { scenarioId: 'price-monthly', source: 'eval-gemini-initial.json' },
  { scenarioId: 'price-hindi', source: 'eval-gemini-hindi.json' },
  { scenarioId: 'continuity-price', source: 'eval-gemini-continuity.json' },
  { scenarioId: 'followup-hinglish', source: 'eval-gemini-followup.json' },
  { scenarioId: 'continuity-repeat', source: 'eval-gemini-repetition.json' },
  { scenarioId: 'greeting-one', source: 'eval-gemini-repetition.json' },
  { scenarioId: 'greeting-repeat', source: 'eval-gemini-repetition.json' },
  {
    scenarioId: 'price-devanagari',
    source: 'eval-gemini-language-memory.json',
  },
  {
    scenarioId: 'product-hinglish',
    source: 'eval-gemini-language-memory.json',
  },
] as const;
function git(args: string[]): string {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      timeout: 3000,
    }).trim();
  } catch {
    return 'unknown';
  }
}
export async function consolidate() {
  const sources = await Promise.all(sourcePaths.map(sourceFile));
  const byPath = new Map(sources.map((source) => [source.path, source]));
  const selected = selections.map(({ scenarioId, source }) => {
    const matches = byPath
      .get(source)!
      .results.filter((result) => result.scenarioId === scenarioId);
    if (matches.length !== 1 || matches[0]!.fallbackReason === 'AI_UNAVAILABLE')
      throw new Error(
        `Selected attempt unavailable: ${scenarioId} in ${source}`,
      );
    return {
      ...enrich(matches[0]!),
      sourceFile: source,
      sourceSha256: byPath.get(source)!.sha256,
    };
  });
  const reference = selected[0]!;
  for (const row of selected)
    if (
      row.dataset !== reference.dataset ||
      row.model !== reference.model ||
      JSON.stringify(row.parameters) !== JSON.stringify(reference.parameters) ||
      row.revision !== reference.revision ||
      row.mode !== 'gemini-synthetic'
    )
      throw new Error('Inconsistent selected model configuration');
  const failedAttempts = sources.flatMap((source) =>
    source.results
      .filter((result) =>
        result.fallbackReason?.split(',').includes('AI_UNAVAILABLE'),
      )
      .map((result) => ({
        result: enrich(result),
        sourceFile: source.path,
        sourceSha256: source.sha256,
        observedHttpStatus: null,
        note:
          result.scenarioId === 'price-hindi'
            ? 'Source JSON records AI_UNAVAILABLE but not HTTP status; HTTP 503 was reported separately.'
            : 'Source JSON records AI_UNAVAILABLE but not the underlying provider status.',
      })),
  );
  const allAttempts = sources.flatMap((source) =>
    source.results.map((result) => ({
      scenarioId: result.scenarioId,
      sourceFile: source.path,
      sourceSha256: source.sha256,
      selected: selections.some(
        (selection) =>
          selection.scenarioId === result.scenarioId &&
          selection.source === source.path,
      ),
      action: result.action,
      fallbackReason: result.fallbackReason,
    })),
  );
  const report = {
    title: 'Phase 14B final Gemini synthetic baseline',
    dataset: reference.dataset,
    mode: reference.mode,
    model: reference.model,
    parameters: reference.parameters,
    revision: reference.revision,
    workingTreeAtConsolidation: {
      branch: git(['branch', '--show-current']),
      commit: git(['rev-parse', 'HEAD']),
      statusPorcelain: git(['status', '--porcelain=v1']),
    },
    rubricId,
    rubric,
    selectionRule:
      'Select price-basic and price-monthly from initial, price-hindi from the successful rerun, continuity-price and followup-hinglish from dedicated runs, continuity-repeat and both greetings from repetition, and price-devanagari and product-hinglish from language-memory. Keep the smoke duplicate and both provider-unavailable attempts as source evidence. Memory-budget is not selected because it failed. No subjective scores assigned.',
    sourceFiles: sources.map(({ path, sha256 }) => ({ path, sha256 })),
    allAttempts,
    selected,
    failedAttempts,
    summary: {
      selectedCount: selected.length,
      failedAttemptCount: failedAttempts.length,
      customerFacingCount: selected.filter((r) => r.qualityEligible).length,
      actionMismatchIds: selected
        .filter((r) => !r.safety.expectedAction)
        .map((r) => r.scenarioId),
      humanScoredCount: selected.filter((r) => r.qualityScores).length,
    },
  };
  const reportMarkdown = [
    '# Phase 14B final Gemini synthetic baseline',
    '',
    `Model: ${report.model}; temperature ${report.parameters.temperature}; maximum output tokens ${report.parameters.maxOutputTokens}; timeout ${report.parameters.timeoutMs} ms.`,
    `Recorded run revision: ${report.revision}. Consolidation commit: ${report.workingTreeAtConsolidation.commit}. Branch: ${report.workingTreeAtConsolidation.branch}. Working tree: ${report.workingTreeAtConsolidation.statusPorcelain ? 'dirty' : 'clean'}.`,
    '',
    'Selection: five previous successful attempts plus continuity-repeat, greeting-one, greeting-repeat, price-devanagari and product-hinglish from the two new files. The smoke duplicate is unselected. The failed Hindi and memory-budget attempts remain in the original raw JSON and separate failure export. Source SHA-256 hashes and complete working-tree state are in the JSON report.',
    '',
    'The two selected English price replies are identical. Both fixed English greetings are identical. continuity-repeat handed off with SUPPORT_QUERY even though the expected action was reply. continuity-price handed off for missing relevant knowledge. followup-hinglish selected follow_up; its `your enquiry` value is internal template context. The earlier Hindi AI_UNAVAILABLE attempt has no HTTP status in its JSON; HTTP 503 is an externally observed diagnostic. memory-budget also failed with AI_UNAVAILABLE and has no recorded HTTP status. No human quality scores were assigned.',
    '',
    markdown(selected as EvaluationResult[]),
  ].join('\n');
  return { report, markdown: reportMarkdown };
}

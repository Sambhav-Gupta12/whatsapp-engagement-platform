import { readFile, writeFile } from 'node:fs/promises';
import { scenarios } from './scenarios.ts';
import { consolidate } from './consolidate.ts';
import {
  assertComparable,
  assertExperimentalComparable,
  classifyContent,
  enrich,
  markdown,
  qualityScore,
  rubricId,
} from './report.ts';
import {
  evaluateScenario,
  type EvaluationResult,
  type QualityScores,
} from './runner.ts';
import { parseGenerationProfile } from './profiles.ts';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
}
async function main() {
  const command = process.argv[2];
  if (command === 'consolidate') {
    const { report, markdown: table } = await consolidate();
    const output =
      arg('--output') ?? 'eval/baselines/gemini-synthetic-consolidated-v2.json';
    await writeFile(output, JSON.stringify(report, null, 2) + '\n', {
      flag: 'wx',
    });
    await writeFile(output.replace(/\.json$/i, '.md'), table, { flag: 'wx' });
    await writeFile(
      output.replace(/\.json$/i, '.failures.json'),
      JSON.stringify(report.failedAttempts, null, 2) + '\n',
      { flag: 'wx' },
    );
    console.log(
      `Consolidated ${report.summary.selectedCount} selected attempts; preserved ${report.summary.failedAttemptCount} failure(s).`,
    );
    return;
  }
  if (command === 'compare') {
    const before = JSON.parse(
      await readFile(arg('--before')!, 'utf8'),
    ) as EvaluationResult[];
    const after = JSON.parse(
      await readFile(arg('--after')!, 'utf8'),
    ) as EvaluationResult[];
    const experimental = process.argv.includes('--experimental');
    if (experimental) assertExperimentalComparable(before, after);
    else assertComparable(before, after);
    const map = new Map(before.map((r) => [r.scenarioId, r]));
    for (const r of after) {
      const prior = map.get(r.scenarioId);
      if (!prior) throw new Error(`Scenario missing: ${r.scenarioId}`);
      console.log(
        `${r.scenarioId}: ${prior.executionPath} -> ${r.executionPath}, quality ${qualityScore(prior) ?? 'unscored'} -> ${qualityScore(r) ?? 'unscored'}, safety ${Object.values(prior.safety).every(Boolean)} -> ${Object.values(r.safety).every(Boolean)}, requests ${prior.providerRequests} -> ${r.providerRequests}, reported tokens ${prior.tokenUsage?.totalTokens ?? 'unavailable'} -> ${r.tokenUsage?.totalTokens ?? 'unavailable'}, pipeline ms ${prior.latencyMs} -> ${r.latencyMs}${experimental && (prior.executionPath !== 'shared-ai-draft' || r.executionPath !== 'shared-ai-draft') ? ' (not generated-reply evidence)' : ''}`,
      );
    }
    return;
  }
  if (command === 'score') {
    const path = arg('--input')!;
    const outputPath = arg('--output');
    if (!outputPath || outputPath === path)
      throw new Error('Scoring requires a new --output file');
    const result = JSON.parse(
      await readFile(path, 'utf8'),
    ) as EvaluationResult[];
    const scenarioId = arg('--scenario')!;
    const item = result.find((r) => r.scenarioId === scenarioId);
    if (!item) throw new Error('Scenario missing');
    if (!classifyContent(item).qualityEligible)
      throw new Error(
        'Conversational quality applies only to customer-facing replies',
      );
    const scores = JSON.parse(
      await readFile(arg('--scores')!, 'utf8'),
    ) as QualityScores;
    const scored = { ...item, qualityScores: scores };
    qualityScore(scored);
    item.qualityScores = scores;
    (item as EvaluationResult & { rubricId: string }).rubricId = rubricId;
    await writeFile(outputPath, JSON.stringify(result, null, 2) + '\n', {
      flag: 'wx',
    });
    return;
  }
  if (command !== 'offline' && command !== 'live')
    throw new Error('Use offline, live, score, compare, or consolidate');
  if (command === 'live' && !process.argv.includes('--allow-gemini-synthetic'))
    throw new Error('Live mode requires --allow-gemini-synthetic');
  const profile = parseGenerationProfile(arg('--profile'));
  const diagnoseRejectedReplies = process.argv.includes(
    '--diagnose-rejected-replies',
  );
  const model = process.env.GEMINI_MODEL;
  const apiKey = process.env.GEMINI_API_KEY;
  const requestedIds =
    arg('--scenarios')?.split(',') ??
    (arg('--scenario') ? [arg('--scenario')!] : undefined);
  const selected = requestedIds
    ? scenarios.filter((s) => requestedIds.includes(s.id))
    : scenarios;
  if (
    !selected.length ||
    (requestedIds &&
      (new Set(requestedIds).size !== requestedIds.length ||
        selected.length !== requestedIds.length))
  )
    throw new Error('Unknown or duplicate scenario ID');
  const maxScenarios = Math.min(
    Number(
      arg('--max-scenarios') ?? (command === 'live' ? 3 : selected.length),
    ),
    32,
  );
  if (!Number.isInteger(maxScenarios) || maxScenarios < 1)
    throw new Error('Invalid scenario limit');
  const results: EvaluationResult[] = [];
  for (const scenario of selected.slice(0, maxScenarios))
    results.push(
      enrich(
        await evaluateScenario(scenario, {
          mode: command === 'live' ? 'gemini-synthetic' : 'mock-fixture',
          model,
          apiKey,
          maxRequests: 4,
          maxDurationMs: 120000,
          profile,
          diagnoseRejectedReplies,
        }),
      ),
    );
  const output = arg('--output') ?? `eval-${command}.json`;
  if (diagnoseRejectedReplies && !output.endsWith('.json'))
    throw new Error(
      'Rejected-reply diagnostics require a new JSON output file',
    );
  await writeFile(
    output,
    output.endsWith('.md')
      ? markdown(results)
      : JSON.stringify(results, null, 2) + '\n',
    { flag: 'wx' },
  );
  console.log(
    `Wrote ${results.length} ${command === 'live' ? 'synthetic Gemini' : 'mock fixture'} results to ${output}`,
  );
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Evaluation failed');
  process.exitCode = 1;
});

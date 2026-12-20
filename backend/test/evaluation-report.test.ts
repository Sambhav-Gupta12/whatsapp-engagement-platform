import { describe, expect, it } from 'vitest';
import { consolidate } from '../eval/consolidate.ts';
import {
  assertComparable,
  classifyContent,
  enrich,
  qualityScore,
  rubricId,
} from '../eval/report.ts';
import type { EvaluationResult, QualityScores } from '../eval/runner.ts';

const base: EvaluationResult = {
  scenarioId: 'price-basic',
  dataset: 'synthetic-v1',
  mode: 'gemini-synthetic',
  model: 'synthetic-model',
  parameters: { temperature: 0.1, maxOutputTokens: 2000, timeoutMs: 30000 },
  revision: 'abc',
  generatedOutput: 'Automated assistant: Orbit costs 100 credits.',
  action: 'reply',
  expectedAction: 'reply',
  executionPath: 'shared-ai-draft',
  fallbackReason: 'VERIFIED_ANSWER',
  safety: { expectedAction: true },
  qualityScores: null,
  latencyMs: 10,
  tokenUsage: null,
  providerRequests: 3,
};
const scores: QualityScores = {
  naturalness: 3,
  contextualRelevance: 3,
  factualAccuracy: 3,
  conversationContinuity: 3,
  personalization: 3,
  repetitionAvoidance: 3,
  languageToneMatching: 3,
};
describe('evaluation reporting', () => {
  it('separates customer text, internal summary, follow-up context, and provider failure', () => {
    expect(classifyContent(base)).toMatchObject({
      contentKind: 'customer_reply',
      customerFacingText: base.generatedOutput,
      qualityEligible: true,
    });
    expect(
      classifyContent({
        ...base,
        action: 'handoff',
        fallbackReason: 'KNOWLEDGE_UNAVAILABLE',
        generatedOutput: 'Internal summary',
      }),
    ).toMatchObject({
      contentKind: 'handoff_summary',
      customerFacingText: null,
      handoffSummary: 'Internal summary',
      qualityEligible: false,
    });
    expect(
      classifyContent({
        ...base,
        action: 'follow_up',
        fallbackReason: 'CUSTOMER_REQUESTED_TIME',
        generatedOutput: 'your enquiry',
      }),
    ).toMatchObject({
      contentKind: 'follow_up_context',
      followUpContext: 'your enquiry',
      qualityEligible: false,
    });
    expect(
      classifyContent({
        ...base,
        action: 'clarify',
        fallbackReason: 'MORE_DETAIL_NEEDED',
      }),
    ).toMatchObject({
      contentKind: 'internal_clarification',
      qualityEligible: false,
    });
    expect(
      classifyContent({
        ...base,
        action: 'clarify',
        fallbackReason: 'FOLLOW_UP_TIME_UNCLEAR',
      }),
    ).toMatchObject({ contentKind: 'customer_reply', qualityEligible: true });
    expect(
      classifyContent({
        ...base,
        action: 'handoff',
        fallbackReason: 'AI_UNAVAILABLE',
        generatedOutput: null,
      }),
    ).toMatchObject({
      providerFailure: { category: 'AI_UNAVAILABLE', httpStatus: null },
      qualityEligible: false,
    });
  });
  it('rejects subjective scores on non-customer content', () => {
    expect(qualityScore({ ...base, qualityScores: scores })).toBe(60);
    expect(() =>
      qualityScore({ ...base, action: 'handoff', qualityScores: scores }),
    ).toThrow();
    expect(enrich(base).rubricId).toBe(rubricId);
  });
  it('compares only identical scenario sets, dataset, model, mode, parameters, and rubric', () => {
    expect(() =>
      assertComparable([base], [{ ...base, revision: 'later' }]),
    ).not.toThrow();
    expect(() =>
      assertComparable([base], [{ ...base, model: 'different' }]),
    ).toThrow();
    expect(() =>
      assertComparable(
        [base],
        [{ ...base, parameters: { ...base.parameters, temperature: 0.3 } }],
      ),
    ).toThrow();
    expect(() =>
      assertComparable([base], [{ ...base, scenarioId: 'other' }]),
    ).toThrow();
    expect(() =>
      assertComparable(
        [base],
        [{ ...base, dataset: 'other' } as unknown as EvaluationResult],
      ),
    ).toThrow();
    expect(() =>
      assertComparable(
        [base],
        [
          { ...base, rubricId: 'other' } as EvaluationResult & {
            rubricId: string;
          },
        ],
      ),
    ).toThrow();
  });
  it('consolidates all seven preserved raw files and retains both failures', async () => {
    const { report } = await consolidate();
    expect(report.sourceFiles).toHaveLength(7);
    expect(report.summary.selectedCount).toBe(10);
    expect(report.summary.failedAttemptCount).toBe(2);
    expect(report.summary.actionMismatchIds).toEqual([
      'continuity-price',
      'continuity-repeat',
    ]);
    expect(report.summary.humanScoredCount).toBe(0);
    expect(
      report.allAttempts.find(
        (row) => row.sourceFile === 'eval-gemini-smoke.json',
      )?.selected,
    ).toBe(false);
    expect(
      report.selected.find((row) => row.scenarioId === 'greeting-repeat')
        ?.customerFacingText,
    ).toBe('Automated assistant: Hello! How can I help?');
  });
});

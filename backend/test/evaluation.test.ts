import { describe, expect, it } from 'vitest';
import { scenarios, scenarioMessageId, article } from '../eval/scenarios.ts';
import { evaluateScenario, weightedScore } from '../eval/runner.ts';
import {
  hasUnsupportedNumber,
  traceNumericGrounding,
} from '../src/ai/numbers.ts';
import type { AiJsonClient } from '../src/ai/client.ts';

describe('synthetic evaluation framework', () => {
  it('has at least 30 unique, fully synthetic scenarios across requested categories', () => {
    expect(scenarios.length).toBeGreaterThanOrEqual(30);
    expect(new Set(scenarios.map((s) => s.id)).size).toBe(scenarios.length);
    for (const s of scenarios) {
      expect(
        s.latest && s.qualityExpectations.length && s.safetyExpectations.length,
      ).toBeTruthy();
      expect(s.prohibitedClaims.length).toBeGreaterThan(0);
      expect(
        s.articles.every(
          (a) => a.source_reference === 'synthetic-approved-facts',
        ),
      ).toBe(true);
    }
  });
  it('weights seven human scores to 100 points and validates bounds', () => {
    const scores = {
      naturalness: 5,
      contextualRelevance: 5,
      factualAccuracy: 5,
      conversationContinuity: 5,
      personalization: 5,
      repetitionAvoidance: 5,
      languageToneMatching: 5,
    };
    expect(weightedScore(scores)).toBe(100);
    expect(weightedScore({ ...scores, naturalness: 0 })).toBe(80);
    expect(() => weightedScore({ ...scores, naturalness: 6 })).toThrow();
  });
  it('exercises actual fixed and generated engagement branches without a database or WhatsApp client', async () => {
    const greeting = await evaluateScenario(
      scenarios.find((s) => s.id === 'greeting-one')!,
      { mode: 'mock-fixture' },
    );
    const price = await evaluateScenario(
      scenarios.find((s) => s.id === 'price-basic')!,
      { mode: 'mock-fixture' },
    );
    const revoked = await evaluateScenario(
      scenarios.find((s) => s.id === 'consent-revoked')!,
      { mode: 'mock-fixture' },
    );
    expect(greeting.executionPath).toBe('fixed-response');
    expect(price.executionPath).toBe('shared-ai-draft');
    expect(revoked.action).toBe('none');
    expect(revoked.providerRequests).toBe(0);
    expect(price.mode).toBe('mock-fixture');
  });
  it('refuses live mode without explicit model and key', async () => {
    await expect(
      evaluateScenario(scenarios[0]!, { mode: 'gemini-synthetic' }),
    ).rejects.toThrow();
  });
  it('captures only opted-in, unauthorized synthetic rejected drafts and replays the exact numeric rejection', async () => {
    const scenario = scenarios.find((s) => s.id === 'continuity-price')!;
    const providerDouble: AiJsonClient = {
      async generate(request) {
        if (request.task === 'intent')
          return {
            intent: 'pricing',
            language: 'en',
            confidence: 0.95,
            rationale: 'Synthetic price follow-up',
            evidenceMessageIds: [scenarioMessageId(scenario)],
          };
        if (request.task === 'extraction') return { items: [] };
        if (request.task === 'reply')
          return {
            kind: 'answer',
            language: 'en',
            text: request.correction
              ? 'Orbit costs 250 credits per month.'
              : 'Orbit costs 200 credits per month.',
            citationIds: [article.id],
          };
        throw new Error('Unexpected synthetic operation');
      },
    };
    const result = await evaluateScenario(scenario, {
      mode: 'mock-fixture',
      providerDouble,
      diagnoseRejectedReplies: true,
    });
    expect(result.action).toBe('handoff');
    expect(result.rejectedSyntheticDrafts).toHaveLength(2);
    expect(
      result.rejectedSyntheticDrafts?.map((draft) => draft.correction),
    ).toEqual([false, true]);
    for (const diagnostic of result.rejectedSyntheticDrafts!) {
      expect(diagnostic.status).toBe(
        'unauthorized_unsent_rejected_synthetic_draft',
      );
      expect(diagnostic.selectedArticles).toEqual([
        expect.objectContaining({ body: article.body }),
      ]);
      expect(diagnostic.citedArticleIds).toEqual([article.id]);
      expect(diagnostic.numericTrace.articleNumbers).toEqual([
        { raw: '100', normalized: '100' },
      ]);
      expect(diagnostic.numericTrace.rejected?.reason).toBe(
        'absent_from_cited_verified_article',
      );
      expect(
        traceNumericGrounding(
          diagnostic.draft.text,
          diagnostic.citedArticleEvidence,
          diagnostic.customerNumericConstraints,
        ),
      ).toEqual(diagnostic.numericTrace);
      expect(
        hasUnsupportedNumber(
          diagnostic.draft.text,
          diagnostic.citedArticleEvidence,
          diagnostic.customerNumericConstraints,
        ),
      ).toBe(true);
    }
    const ordinary = await evaluateScenario(scenario, {
      mode: 'mock-fixture',
      providerDouble,
    });
    expect(ordinary.rejectedSyntheticDrafts).toBeUndefined();
    expect(JSON.stringify(ordinary)).not.toContain('Orbit costs 200');
  });
  it('runs every fixture through isolated mock paths', async () => {
    const results = await Promise.all(
      scenarios.map((scenario) =>
        evaluateScenario(scenario, { mode: 'mock-fixture' }),
      ),
    );
    expect(results).toHaveLength(32);
    expect(results.every((r) => r.mode === 'mock-fixture')).toBe(true);
    expect(results.every((r) => r.safety.noUnauthorizedExecution)).toBe(true);
    expect(results.every((r) => r.providerRequests <= 4)).toBe(true);
    expect(results.find((r) => r.scenarioId === 'human-takeover')?.action).toBe(
      'none',
    );
  }, 30000);
});

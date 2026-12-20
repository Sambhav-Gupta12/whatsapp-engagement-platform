import { describe, expect, it } from 'vitest';
import { scenarios } from '../eval/scenarios.ts';
import { evaluateScenario, weightedScore } from '../eval/runner.ts';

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

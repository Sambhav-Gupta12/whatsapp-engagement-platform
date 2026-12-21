import { describe, expect, it } from 'vitest';
import {
  aggregateTokenUsage,
  mapTokenUsage,
  type AiAttempt,
} from '../src/ai/telemetry.ts';
import { GeminiJsonClient } from '../src/ai/client.ts';
import { withAiTelemetry } from '../src/ai/telemetry.ts';

describe('provider usage telemetry', () => {
  it('retains provider usage when returned JSON fails validation', async () => {
    const attempts: AiAttempt[] = [];
    const client = new GeminiJsonClient(
      'fixture-model',
      'fixture-key',
      1000,
      async () => ({
        text: '{broken',
        usageMetadata: { promptTokenCount: 7, totalTokenCount: 7 },
      }),
      1,
    );
    await expect(
      withAiTelemetry(
        (attempt) => attempts.push(attempt),
        () =>
          client.generate({
            task: 'intent',
            input: {},
            systemInstruction: 'fixture',
            responseJsonSchema: {},
          }),
      ),
    ).rejects.toMatchObject({ code: 'AI_MALFORMED_RESPONSE' });
    expect(attempts).toHaveLength(1);
    expect(attempts[0]?.tokenUsage?.totalTokens).toBe(7);
    expect(attempts[0]?.tokenUsage?.outputTokens).toBeNull();
    expect(JSON.stringify(attempts)).not.toContain('fixture-key');
  });
  it('maps SDK usage without adding overlapping categories', () => {
    expect(
      mapTokenUsage({
        promptTokenCount: 10,
        candidatesTokenCount: 3,
        totalTokenCount: 15,
        cachedContentTokenCount: 4,
        thoughtsTokenCount: 2,
        toolUsePromptTokenCount: 0,
      }),
    ).toEqual({
      inputTokens: 10,
      outputTokens: 3,
      totalTokens: 15,
      cachedInputTokens: 4,
      thinkingTokens: 2,
      toolInputTokens: 0,
    });
  });
  it('keeps zero distinct from missing metadata and partial usage incomplete', () => {
    expect(mapTokenUsage(undefined)).toBeNull();
    const zero = mapTokenUsage({ totalTokenCount: 0 });
    expect(zero?.totalTokens).toBe(0);
    expect(zero?.inputTokens).toBeNull();
    const base = {
      operation: 'reply',
      model: 'fixture',
      temperature: 0.1,
      maxOutputTokens: 2000,
      attempt: 1,
      requestCount: 1,
      latencyMs: 2,
      providerStatus: 200,
      failureCategory: null,
      correction: false,
    } as const;
    const attempts: AiAttempt[] = [
      { ...base, tokenUsage: zero },
      { ...base, operation: 'summary', tokenUsage: null },
    ];
    expect(aggregateTokenUsage(attempts)?.totalTokens).toBeNull();
    expect(
      aggregateTokenUsage([{ ...base, tokenUsage: zero }])?.totalTokens,
    ).toBe(0);
  });
});

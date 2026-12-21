import { ApiError } from '@google/genai';
import { describe, expect, it, vi } from 'vitest';
import { GeminiJsonClient } from '../src/ai/client.ts';
import { withAiTelemetry, type AiAttempt } from '../src/ai/telemetry.ts';
import { parseGenerationProfile } from '../eval/profiles.ts';
import {
  assertComparable,
  assertExperimentalComparable,
  enrich,
} from '../eval/report.ts';
import { evaluateScenario } from '../eval/runner.ts';
import { scenarios } from '../eval/scenarios.ts';

const request = (task: 'reply' | 'intent', correction = false) => ({
  task,
  input: {},
  systemInstruction: 'synthetic',
  responseJsonSchema: {},
  ...(correction
    ? {
        correction: { code: 'SCHEMA_INVALID', path: 'text' },
        singleAttempt: true,
      }
    : {}),
});

describe('reply generation profiles', () => {
  it('defaults to control and rejects unknown profiles', () => {
    expect(parseGenerationProfile(undefined)).toBe('control');
    expect(parseGenerationProfile('naturalness')).toBe('naturalness');
    expect(parseGenerationProfile('efficiency')).toBe('efficiency');
    expect(() => parseGenerationProfile('extreme')).toThrow();
    expect(
      () =>
        new GeminiJsonClient('model', 'key', 1000, undefined, 1, {
          temperature: -1,
          maxOutputTokens: 1000,
        }),
    ).toThrow();
  });
  it('applies settings only to reply, including correction, and records effective values', async () => {
    const generate = vi.fn().mockResolvedValue({ text: '{}' });
    const attempts: AiAttempt[] = [];
    const client = new GeminiJsonClient('model', 'key', 1000, generate, 1, {
      temperature: 0.4,
      maxOutputTokens: 2000,
    });
    await withAiTelemetry(
      (attempt) => attempts.push(attempt),
      async () => {
        await client.generate(request('intent'));
        await client.generate(request('reply'));
        await client.generate(request('reply', true));
      },
    );
    expect(
      generate.mock.calls.map(([value]) => [
        value.config.temperature,
        value.config.maxOutputTokens,
      ]),
    ).toEqual([
      [0.1, 2000],
      [0.4, 2000],
      [0.4, 2000],
    ]);
    expect(
      attempts.map((value) => [
        value.temperature,
        value.maxOutputTokens,
        value.correction,
      ]),
    ).toEqual([
      [0.1, 2000, false],
      [0.4, 2000, false],
      [0.4, 2000, true],
    ]);
  });
  it('retains reply settings on retry', async () => {
    const generate = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError({ status: 503, message: 'temporary' }),
      )
      .mockResolvedValueOnce({ text: '{}' });
    const client = new GeminiJsonClient('model', 'key', 1000, generate, 3, {
      temperature: 0.1,
      maxOutputTokens: 1000,
    });
    await client.generate(request('reply'));
    expect(generate).toHaveBeenCalledTimes(2);
    expect(
      generate.mock.calls.every(
        ([value]) => value.config.maxOutputTokens === 1000,
      ),
    ).toBe(true);
  });
  it('records profiles on the unchanged 32-case synthetic dataset and validates isolated comparison', async () => {
    expect(scenarios).toHaveLength(32);
    const scenario = scenarios.find((row) => row.id === 'price-basic')!;
    const control = enrich(
      await evaluateScenario(scenario, { mode: 'mock-fixture' }),
    );
    const natural = enrich(
      await evaluateScenario(scenario, {
        mode: 'mock-fixture',
        profile: 'naturalness',
      }),
    );
    expect(control.qualityScores).toBeNull();
    expect(natural.operationParameters?.nonReply).toEqual({
      temperature: 0.1,
      maxOutputTokens: 2000,
    });
    expect(
      natural.aiOperations?.find((row) => row.operation === 'reply')
        ?.temperature,
    ).toBe(0.4);
    expect(() =>
      assertExperimentalComparable([control], [natural]),
    ).not.toThrow();
    expect(() => assertComparable([control], [natural])).toThrow();
    const historical = {
      ...control,
      generationProfile: undefined,
      operationParameters: undefined,
      implementationSnapshot: undefined,
    };
    expect(() =>
      assertComparable([historical], [{ ...historical }]),
    ).not.toThrow();
    expect(() =>
      assertExperimentalComparable(
        [control],
        [{ ...natural, implementationSnapshot: 'changed' }],
      ),
    ).toThrow();
    expect(() =>
      assertExperimentalComparable(
        [control],
        [
          {
            ...natural,
            operationParameters: {
              reply: { temperature: 0.4, maxOutputTokens: 2000 },
              nonReply: { temperature: 0.4, maxOutputTokens: 2000 },
            },
          },
        ],
      ),
    ).toThrow();
    expect(() =>
      assertExperimentalComparable(
        [{ ...control, implementationSnapshot: undefined }],
        [natural],
      ),
    ).toThrow();
  });
});

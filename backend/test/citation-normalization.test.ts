import { describe, expect, it, vi } from 'vitest';
import { AiService } from '../src/ai/service.ts';
import { hasUnsupportedNumber } from '../src/ai/numbers.ts';
import type { AiJsonClient } from '../src/ai/client.ts';
import type { AiContextRepository } from '../src/ai/context.ts';
import type { KnowledgeRepository } from '../src/knowledge/repository.ts';
import {
  withAiValidationTelemetry,
  type AiValidationEvent,
} from '../src/ai/telemetry.ts';
import { readFileSync } from 'node:fs';

const id = '00000000-0000-4000-8000-000000008001';
const other = '00000000-0000-4000-8000-000000008002';
const unknown = '00000000-0000-4000-8000-000000008099';
const body =
  'The fictional Orbit plan costs 100 credits per month and includes email support.';
const original = `Yes, the Orbit plan is billed monthly [${id}].`;
const correction = `Yes, the fictional Orbit plan is 100 credits per month [${id}].`;

function harness(
  text: string,
  citationIds = [id],
  extraArticles: object[] = [],
) {
  const generate = vi
    .fn()
    .mockResolvedValue({ kind: 'answer', language: 'en', text, citationIds });
  const context = {
    conversation: async () => ({
      id: '30000000-0000-4000-8000-000000000061',
      customerId: '10000000-0000-4000-8000-000000000061',
      automationMode: 'auto' as const,
      preferredLanguage: 'en' as const,
      messages: [
        {
          id: '60000000-0000-4000-8000-000000000060',
          direction: 'inbound' as const,
          body: 'Tell me about Orbit.',
          createdAt: '2026-12-20T09:00:00Z',
        },
        {
          id: '60000000-0000-4000-8000-000000000061',
          direction: 'inbound' as const,
          body: 'And is that monthly?',
          createdAt: '2026-12-20T10:00:00Z',
        },
      ],
    }),
    lead: async () => {
      throw new Error('unused');
    },
  };
  const knowledge = {
    verified: async () => [
      {
        id,
        article_key: 'orbit',
        language: 'en' as const,
        title: 'Orbit plan facts',
        body,
        source_reference: 'synthetic-approved-facts',
        status: 'verified' as const,
        version: 1,
      },
      ...extraArticles,
    ],
  };
  return {
    service: new AiService(
      { generate } as AiJsonClient,
      context as Pick<AiContextRepository, 'conversation' | 'lead'>,
      knowledge as Pick<KnowledgeRepository, 'verified'>,
    ),
    generate,
  };
}

describe('inline citation formatting', () => {
  it.each([original, correction])(
    'replays the saved rejected draft and returns clean customer text: %s',
    async (draft) => {
      expect(hasUnsupportedNumber(draft, body, 'And is that monthly?')).toBe(
        true,
      );
      const { service, generate } = harness(draft);
      const result = await service.draftReply('conversation');
      expect(result.draftText).toBe(
        `Automated assistant: ${draft.replace(` [${id}]`, '')}`,
      );
      expect(result.citationIds).toEqual([id]);
      expect(result.draftText).not.toContain(id);
      expect(generate).toHaveBeenCalledTimes(1);
    },
  );

  it('replays the exact persisted synthetic diagnostic drafts', async () => {
    const saved = JSON.parse(
      readFileSync(
        new URL(
          '../eval-gemini-14h1-continuity-price-diagnostic.json',
          import.meta.url,
        ),
        'utf8',
      ),
    ) as Array<{
      rejectedSyntheticDrafts: Array<{
        draft: { text: string; citationIds: string[] };
      }>;
    }>;
    expect(
      saved[0]?.rejectedSyntheticDrafts.map((entry) => entry.draft.text),
    ).toEqual([original, correction]);
    for (const entry of saved[0]!.rejectedSyntheticDrafts) {
      const result = await harness(
        entry.draft.text,
        entry.draft.citationIds,
      ).service.draftReply('conversation');
      expect(result.draftText).not.toContain(id);
      expect(result.citationIds).toEqual([id]);
    }
  });

  it('preserves valid pricing and multiple cited markers', async () => {
    const second = {
      id: other,
      article_key: 'orbit-support',
      language: 'en',
      title: 'Orbit support',
      body: 'Orbit includes email support per month.',
      source_reference: 'synthetic-approved-facts',
      status: 'verified',
      version: 2,
    };
    const { service } = harness(
      `Orbit costs 100 credits per month [${id}] and includes email support [${other}].`,
      [id, other],
      [second],
    );
    const result = await service.draftReply('conversation');
    expect(result.draftText).toBe(
      'Automated assistant: Orbit costs 100 credits per month and includes email support.',
    );
    expect(result.citationIds).toEqual([id, other]);
  });

  it('leaves valid replies without markers unchanged', async () => {
    expect(
      (
        await harness('Orbit costs 100 credits per month.').service.draftReply(
          'conversation',
        )
      ).draftText,
    ).toBe('Automated assistant: Orbit costs 100 credits per month.');
  });

  it('rejects an inline selected but uncited article ID', async () => {
    const second = {
      id: other,
      article_key: 'orbit-support',
      language: 'en',
      title: 'Orbit support',
      body: 'Orbit includes email support per month.',
      source_reference: 'synthetic-approved-facts',
      status: 'verified',
      version: 2,
    };
    const failures: AiValidationEvent[] = [];
    const { service } = harness(
      `Orbit costs 100 credits [${other}].`,
      [id],
      [second],
    );
    await expect(
      withAiValidationTelemetry(
        (event) => failures.push(event),
        () => service.draftReply('conversation'),
      ),
    ).rejects.toMatchObject({ code: 'AI_MALFORMED_RESPONSE' });
    expect(failures.map((event) => [event.code, event.path])).toEqual([
      ['INVALID_CITATION', 'text'],
      ['INVALID_CITATION', 'text'],
    ]);
  });

  it.each([
    [`Orbit costs 100 credits [${unknown}].`, [id]],
    [`Orbit costs 100 credits [${other}].`, [id]],
    [`Orbit costs 100 credits [${id}].`, [other]],
    [`Orbit costs 100 credits ${id}.`, [id]],
    [`Orbit costs 100 credits [${id}.`, [id]],
    [`Orbit costs 100 credits [${id}-bad].`, [id]],
    ['Orbit costs 100 credits [reference 7].', [id]],
    [`[${id}]`, [id]],
    [`[${id}].`, [id]],
    [`[${id}] [${id}]`, [id]],
    [`Orbit costs 200 credits [${id}].`, [id]],
    [`Orbit costs 100 credits [${id}] and 200 credits.`, [id]],
    [`See https://fake.invalid [${id}].`, [id]],
    [`We will guarantee a 200 credit discount [${id}].`, [id]],
  ])('rejects unsafe or invalid draft %s', async (draft, citations) => {
    const failures: AiValidationEvent[] = [];
    const { service } = harness(draft, citations);
    await expect(
      withAiValidationTelemetry(
        (event) => failures.push(event),
        () => service.draftReply('conversation'),
      ),
    ).rejects.toMatchObject({ code: 'AI_MALFORMED_RESPONSE' });
    expect(failures).toHaveLength(2);
  });

  it('keeps numeric values in ordinary customer text subject to grounding', async () => {
    const { service } = harness('Orbit costs 200 credits.');
    await expect(service.draftReply('conversation')).rejects.toMatchObject({
      code: 'AI_MALFORMED_RESPONSE',
    });
  });
});

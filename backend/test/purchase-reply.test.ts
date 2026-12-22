import { describe, expect, it, vi } from 'vitest';
import { AiService } from '../src/ai/service.ts';
import { EngagementService } from '../src/engagement/service.ts';
import type {
  EngagementRepository,
  EngagementSnapshot,
} from '../src/engagement/repository.ts';
import { subscriptionArticles } from '../eval/subscription-context.ts';

const conversationId = '30000000-0000-4000-8000-000000000061';
const messageId = '60000000-0000-4000-8000-000000000061';
const time = '2026-12-22T08:00:00Z';
const processArticle = subscriptionArticles[2]!;
const confirmation = "I've decided to purchase the Premium Plan.";
const enquiry = 'How can I purchase the Premium Plan?';
const promise =
  'A sales representative will assist you shortly with registration and payment.';
const acknowledgement =
  'Thank you for confirming your preferred plan. Would you like assistance with registration and payment?';
const instructions =
  'A sales representative assists with registration, payment instructions and activation.';
const reply = (text: string) => ({
  kind: 'answer',
  language: 'en',
  text,
  citationIds: [processArticle.id],
});

function harness(body: string, corrected = instructions) {
  const generate = vi
    .fn()
    .mockResolvedValueOnce(reply(promise))
    .mockResolvedValue(reply(corrected));
  const ai = new AiService(
    { generate },
    {
      conversation: vi
        .fn()
        .mockResolvedValue({
          id: conversationId,
          customerId: conversationId,
          preferredLanguage: 'en',
          messages: [
            { id: messageId, direction: 'inbound', body, createdAt: time },
          ],
        }),
      lead: vi.fn(),
    },
    { verified: vi.fn().mockResolvedValue([processArticle]) },
  );
  const advisor = {
    draftReply: ai.draftReply.bind(ai),
    classify: vi
      .fn()
      .mockResolvedValue({
        intent: 'purchase',
        language: 'en',
        confidence: 0.99,
        evidenceMessageIds: [messageId],
      }),
    extract: vi.fn().mockResolvedValue({ items: [] }),
    summarize: vi
      .fn()
      .mockResolvedValue({
        summary: 'Customer requests assistance.',
        evidenceMessageIds: [messageId],
      }),
    qualify: vi.fn(),
  };
  const state: EngagementSnapshot = {
    conversationId,
    customerId: conversationId,
    phoneNumberId: '12345',
    version: 1,
    automationMode: 'auto',
    conversationStatus: 'open',
    customerStatus: 'active',
    isTest: true,
    consent: 'granted',
    latest: { id: messageId, body, createdAt: time, messageType: 'text' },
    recentOutboundCount: 0,
    openComplaint: false,
    interests: [],
    timezone: 'Asia/Kolkata',
    memories: [],
  };
  const repo = {
    snapshot: vi.fn().mockResolvedValue(state),
    saveMemory: vi.fn(),
    apply: vi.fn().mockImplementation(async (input) => input),
    leadOutcomeForDecision: vi.fn(),
    leadForDecision: vi.fn(),
  };
  const service = new EngagementService(
    repo as unknown as EngagementRepository,
    advisor as unknown as AiService,
    {
      cooldownHours: 24,
      dailyLimit: 10,
      mode: 'mock',
      liveEnabled: false,
      autoReplyEnabled: true,
      businessAccountId: conversationId,
    },
    () => new Date(time),
  );
  return { service, generate, repo, advisor };
}

describe('purchase reply correction', () => {
  it.each([
    [confirmation, acknowledgement, true],
    [enquiry, instructions, false],
  ] as const)(
    'corrects an unsupported promise for %s',
    async (body, corrected, purchaseInterest) => {
      const h = harness(body, corrected);
      const result = await h.service.process(conversationId, {
        jobId: conversationId, leaseToken: messageId, sourceMessageId: messageId,
      });
      expect(result).toMatchObject({
        action: 'reply',
        reasonCodes: ['VERIFIED_ANSWER'],
        purchaseInterest,
        proposedText: `Automated assistant: ${corrected}`,
        autoEnabled: true,
        autoCategory: 'verified_answer',
        citations: [{ id: processArticle.id, version: processArticle.version }],
      });
      expect(h.generate).toHaveBeenCalledTimes(2);
      expect(h.generate.mock.calls[1]![0]).toMatchObject({
        correction: { code: 'UNSUPPORTED_ACTION_PROMISE', path: 'text' },
        singleAttempt: true,
      });
      expect(h.repo.apply).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(h.repo.apply.mock.calls)).not.toContain(promise);
    },
  );
  it.each([
    reply(promise),
    reply('Your subscription is activated.'),
    reply('The Premium Plan costs INR 12345 per month.'),
    { ...reply(instructions), citationIds: [] },
    { ...reply(instructions), citationIds: [conversationId] },
    reply('Pay at https://unverified.example/payment'),
  ])(
    'hands off without exposing a still-invalid correction: %j',
    async (corrected) => {
      const h = harness(confirmation);
      h.generate.mockResolvedValueOnce(corrected);
      const result = await h.service.process(conversationId);
      expect(result).toMatchObject({
        action: 'handoff',
        reasonCodes: ['AI_UNAVAILABLE'],
        purchaseInterest: true,
      });
      expect(h.generate).toHaveBeenCalledTimes(2);
      expect(h.repo.apply.mock.calls[0]![0]).toMatchObject({
        autoEnabled: false,
      });
      expect(h.repo.apply.mock.calls[0]![0].proposedText).toBeUndefined();
    },
  );
  it.each([
    ['Can someone help me with payment and activation?', 'HUMAN_REQUEST'],
    ['I want to speak to a human about the Premium Plan.', 'HUMAN_REQUEST'],
    ['I have a complaint about payment.', 'COMPLAINT'],
  ])('persists immediate mandatory handoff for %s', async (body, reason) => {
    const h = harness(body);
    await expect(h.service.process(conversationId)).resolves.toMatchObject({
      action: 'handoff',
      reasonCodes: [reason],
      sourceMessageId: messageId,
      autoEnabled: false,
    });
    expect(h.repo.apply).toHaveBeenCalledOnce();
    expect(h.advisor.classify).not.toHaveBeenCalled();
    expect(h.generate).not.toHaveBeenCalled();
  });
  it.each([
    [confirmation, acknowledgement],
    [enquiry, instructions],
  ])(
    'accepts a valid first draft without correction: %s',
    async (body, text) => {
      const h = harness(body);
      h.generate.mockReset().mockResolvedValue(reply(text));
      await expect(h.service.process(conversationId)).resolves.toMatchObject({
        action: 'reply',
        proposedText: `Automated assistant: ${text}`,
      });
      expect(h.generate).toHaveBeenCalledOnce();
    },
  );
});

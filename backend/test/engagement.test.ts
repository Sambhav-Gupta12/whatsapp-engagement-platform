import { describe, expect, it, vi } from 'vitest';
import {
  EngagementService,
  policyGate,
  relevantMemory,
} from '../src/engagement/service.ts';
import {
  dispatchFollowUpJob,
  type FollowUpQueue,
} from '../src/engagement/dispatch.ts';
import type {
  EngagementRepository,
  EngagementSnapshot,
} from '../src/engagement/repository.ts';
import type { AiService } from '../src/ai/service.ts';
import type { WhatsAppClient } from '../src/whatsapp/client.ts';
import { WhatsAppApiError } from '../src/whatsapp/client.ts';

const conversationId = '11111111-1111-4111-8111-111111111111';
const customerId = '22222222-2222-4222-8222-222222222222';
const messageId = '33333333-3333-4333-8333-333333333333';
const templateId = '44444444-4444-4444-8444-444444444444';
const now = new Date('2026-12-13T10:00:00.000Z');
function snapshot(body = 'What is the price?'): EngagementSnapshot {
  return {
    conversationId,
    customerId,
    phoneNumberId: '12345',
    version: 2,
    automationMode: 'auto',
    conversationStatus: 'open',
    customerStatus: 'active',
    isTest: true,
    consent: 'granted',
    latest: {
      id: messageId,
      body,
      createdAt: now.toISOString(),
      messageType: 'text',
    },
    recentOutboundCount: 0,
    openComplaint: false,
    interests: ['chairs'],
    memories: [],
  };
}
function harness(state = snapshot(), autoReplyEnabled = false) {
  const repo = {
    snapshot: vi.fn().mockResolvedValue(state),
    saveMemory: vi.fn().mockResolvedValue('memory'),
    apply: vi.fn().mockImplementation(async (input) => input),
  };
  const ai = {
    extract: vi.fn().mockResolvedValue({ items: [], advisory: true }),
    classify: vi
      .fn()
      .mockResolvedValue({ intent: 'pricing', confidence: 0.01 }),
    draftReply: vi.fn().mockResolvedValue({
      kind: 'answer',
      draftText: 'Automated assistant: Price is 100.',
      sources: [{ id: 'verified' }],
    }),
    summarize: vi.fn().mockResolvedValue({
      summary: 'Customer asked about pricing.',
      evidenceMessageIds: [messageId],
    }),
  };
  const service = new EngagementService(
    repo as unknown as EngagementRepository,
    ai as unknown as AiService,
    {
      mode: 'mock',
      followUpTemplateId: templateId,
      cooldownHours: 24,
      dailyLimit: 3,
      liveEnabled: false,
      autoReplyEnabled,
    },
    () => now,
  );
  return { repo, ai, service };
}

describe('engagement journey', () => {
  it('hands a low-confidence automatic enquiry to staff', async () => {
    const h = harness(snapshot('What is the price?'), true);
    expect(await h.service.process(conversationId)).toMatchObject({
      action: 'handoff',
      reasonCodes: ['LOW_CONFIDENCE'],
    });
  });
  it('saves explicit interest and a grounded reply decision without using model confidence', async () => {
    const h = harness();
    h.ai.extract.mockResolvedValue({
      items: [
        { kind: 'interest', value: 'chairs', sourceMessageId: messageId },
      ],
    });
    const result = await h.service.process(conversationId);
    expect(result).toMatchObject({
      action: 'reply',
      reasonCodes: ['VERIFIED_ANSWER'],
    });
    expect(h.repo.saveMemory).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'interest', sourceMessageId: messageId }),
    );
    expect(h.ai.draftReply).toHaveBeenCalledOnce();
  });
  it('schedules an explicit customer time with a contextual approved-template path', async () => {
    const h = harness(
      snapshot('Please follow up about chairs tomorrow at 4 pm'),
    );
    h.ai.extract.mockResolvedValue({
      items: [
        { kind: 'requirement', value: 'chairs', sourceMessageId: messageId },
        {
          kind: 'follow_up_time',
          value: '2026-12-14T10:30:00+05:30',
          sourceMessageId: messageId,
        },
      ],
    });
    const result = await h.service.process(conversationId);
    expect(result).toMatchObject({
      action: 'follow_up',
      reasonCodes: ['CUSTOMER_REQUESTED_TIME'],
      requestedAt: '2026-12-14T05:00:00.000Z',
      templateId,
      proposedText: 'chairs',
    });
    expect(h.ai.draftReply).not.toHaveBeenCalled();
  });
  it('hands off explicit human requests with a cited concise summary', async () => {
    const h = harness(snapshot('I want a human agent'));
    const result = await h.service.process(conversationId);
    expect(result).toMatchObject({
      action: 'handoff',
      reasonCodes: ['HUMAN_REQUEST'],
      proposedText: 'Customer asked about pricing.',
    });
    expect(h.repo.saveMemory).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'summary',
        evidenceMessageIds: [messageId],
      }),
    );
    expect(h.ai.extract).not.toHaveBeenCalled();
  });
  it('still routes a human request to staff when outreach consent is absent', async () => {
    const state = snapshot('Please connect me to a human agent');
    state.consent = null;
    const h = harness(state);
    expect(await h.service.process(conversationId)).toMatchObject({
      action: 'handoff',
      reasonCodes: ['HUMAN_REQUEST'],
    });
  });
  it.each([
    ['complaint', 'This is a complaint', 'COMPLAINT'],
    ['sensitive', 'I have a legal notice', 'SENSITIVE_CONVERSATION'],
    ['opt out', 'STOP', 'CONSENT_REQUIRED'],
    ['sentence opt out', 'Please stop messaging me', 'CONSENT_REQUIRED'],
    [
      'marketing opt out',
      'Stop sending promotional offers',
      'MARKETING_RESTRICTED',
    ],
    [
      'ambiguous restriction',
      'Too many messages',
      'MARKETING_RESTRICTION_REVIEW',
    ],
  ])('applies %s policy before Gemini', async (_label, body, reason) => {
    const h = harness(snapshot(body));
    const result = await h.service.process(conversationId);
    expect(result).toMatchObject({ reasonCodes: [reason] });
    expect(h.ai.extract).not.toHaveBeenCalled();
  });
  it('suppresses automation during takeover and cooldown', async () => {
    const human = snapshot();
    human.automationMode = 'human';
    expect(policyGate(human, 'mock')).toMatchObject({
      action: 'none',
      reasonCodes: ['HUMAN_TAKEOVER'],
    });
    const cooled = snapshot();
    cooled.recentOutboundCount = 1;
    const h = harness(cooled);
    expect(await h.service.process(conversationId)).toMatchObject({
      action: 'none',
      reasonCodes: ['COOLDOWN'],
    });
    expect(h.ai.draftReply).not.toHaveBeenCalled();
  });
  it('does not create a handoff for an archived customer with a complaint', async () => {
    const archived = snapshot('I have a complaint');
    archived.customerStatus = 'archived';
    const h = harness(archived);
    expect(await h.service.process(conversationId)).toMatchObject({
      action: 'none',
      reasonCodes: ['CUSTOMER_INELIGIBLE'],
    });
    expect(h.ai.extract).not.toHaveBeenCalled();
    expect(h.ai.summarize).not.toHaveBeenCalled();
  });
  it('escalates missing facts and provider failures', async () => {
    const h = harness();
    h.ai.draftReply.mockResolvedValue({
      kind: 'clarify',
      sources: [],
      draftText: 'More info?',
    });
    expect(await h.service.process(conversationId)).toMatchObject({
      action: 'handoff',
      reasonCodes: ['KNOWLEDGE_UNAVAILABLE'],
    });
    const second = harness();
    second.ai.classify.mockRejectedValue(new Error('Gemini unavailable'));
    expect(await second.service.process(conversationId)).toMatchObject({
      action: 'handoff',
      reasonCodes: ['AI_UNAVAILABLE'],
    });
  });
  it('uses AI interpretation for a Hindi follow-up and requests a precise time', async () => {
    const h = harness(snapshot('कल संपर्क करिए'));
    h.ai.classify.mockResolvedValue({
      intent: 'follow_up',
      language: 'hi',
      confidence: 0.1,
    });
    expect(await h.service.process(conversationId)).toMatchObject({
      action: 'clarify',
      reasonCodes: ['FOLLOW_UP_TIME_UNCLEAR'],
      proposedText: expect.stringContaining('किस समय'),
    });
  });
  it('escalates a complaint interpreted by Gemini without trusting its confidence', async () => {
    const h = harness(snapshot('I need to report a serious issue'));
    h.ai.classify.mockResolvedValue({
      intent: 'complaint',
      language: 'en',
      confidence: 0.01,
    });
    expect(await h.service.process(conversationId)).toMatchObject({
      action: 'handoff',
      reasonCodes: ['AI_COMPLAINT'],
    });
  });
  it('sends one due template using mocked WhatsApp', async () => {
    const job = { job_id: 'job', lease_token: 'lease' };
    const queue = {
      claim: vi.fn().mockResolvedValue(job),
      prepare: vi.fn().mockResolvedValue({
        action: 'send',
        message_id: 'message',
        phone_e164: '+15550000001',
        phone_number_id: '12345',
        template_name: 'follow_up',
        template_language: 'en',
        components: [],
      }),
      finish: vi.fn(),
      fail: vi.fn(),
    } as unknown as FollowUpQueue;
    const client = {
      sendTemplate: vi.fn().mockResolvedValue('wamid.1'),
    } as unknown as WhatsAppClient;
    expect(await dispatchFollowUpJob(queue, client, 1000, 24)).toBe(true);
    expect(client.sendTemplate).toHaveBeenCalledOnce();
    expect(queue.finish).toHaveBeenCalledWith(job, 'message', 'wamid.1', null);
  });
  it('runs an interpreted request through scheduling and mocked template delivery', async () => {
    const h = harness(
      snapshot('Please follow up about chairs at 4 pm tomorrow'),
    );
    h.ai.extract.mockResolvedValue({
      items: [
        { kind: 'interest', value: 'chairs', sourceMessageId: messageId },
        {
          kind: 'follow_up_time',
          value: '2026-12-14T16:00:00+05:30',
          sourceMessageId: messageId,
        },
      ],
    });
    const decision = await h.service.process(conversationId);
    expect(decision).toMatchObject({
      action: 'follow_up',
      templateId,
      requestedAt: '2026-12-14T10:30:00.000Z',
    });
    const job = { job_id: 'job-journey', lease_token: 'lease-journey' };
    const queue = {
      claim: vi.fn().mockResolvedValue(job),
      prepare: vi.fn().mockResolvedValue({
        action: 'send',
        message_id: 'message-journey',
        phone_e164: '+15550000001',
        phone_number_id: '12345',
        template_name: 'follow_up',
        template_language: 'en',
        components: [
          {
            type: 'body',
            parameters: [{ type: 'text', text: decision.proposedText }],
          },
        ],
      }),
      finish: vi.fn(),
      fail: vi.fn(),
    } as unknown as FollowUpQueue;
    const client = {
      sendTemplate: vi.fn().mockResolvedValue('wamid.journey'),
    } as unknown as WhatsAppClient;
    await dispatchFollowUpJob(queue, client, 1000, 24);
    expect(client.sendTemplate).toHaveBeenCalledWith(
      '12345',
      '15550000001',
      'follow_up',
      'en',
      [{ type: 'body', parameters: [{ type: 'text', text: 'chairs' }] }],
    );
    expect(queue.finish).toHaveBeenCalledWith(
      job,
      'message-journey',
      'wamid.journey',
      null,
    );
  });
  it('records ambiguous Meta failures without a second API call', async () => {
    const job = { job_id: 'job', lease_token: 'lease' };
    const queue = {
      claim: vi.fn().mockResolvedValue(job),
      prepare: vi.fn().mockResolvedValue({
        action: 'send',
        message_id: 'message',
        phone_e164: '+15550000001',
        phone_number_id: '12345',
        template_name: 'follow_up',
        template_language: 'en',
        components: [],
      }),
      finish: vi.fn(),
      fail: vi.fn(),
    } as unknown as FollowUpQueue;
    const client = {
      sendTemplate: vi.fn().mockRejectedValue(new WhatsAppApiError(503, true)),
    } as unknown as WhatsAppClient;
    await dispatchFollowUpJob(queue, client, 1000, 24);
    expect(queue.finish).toHaveBeenCalledWith(
      job,
      'message',
      null,
      'UNCERTAIN',
    );
    expect(client.sendTemplate).toHaveBeenCalledOnce();
  });
  it('selects only task-relevant memory', () => {
    const state = snapshot('Need chairs');
    state.memories = [
      {
        id: '1',
        kind: 'interest',
        memory_key: 'a',
        value: 'chairs',
        source_message_id: messageId,
        observed_at: now.toISOString(),
      },
      {
        id: '2',
        kind: 'budget',
        memory_key: 'b',
        value: '5000',
        source_message_id: messageId,
        observed_at: now.toISOString(),
      },
    ];
    expect(relevantMemory(state)).toEqual([
      { kind: 'interest', value: 'chairs', sourceMessageId: messageId },
      { kind: 'budget', value: '5000', sourceMessageId: messageId },
    ]);
  });
});

import { unsupportedActionPromise } from '../ai/action-promises.ts';
export { unsupportedActionPromise } from '../ai/action-promises.ts';
import { asksRecommendationReason } from '../ai/retrieval.ts';
import { memoryRecall, recommendationMemory } from './memory-recall.ts';
import { HttpError } from '../shared/errors.ts';
import { AiProviderError } from '../ai/client.ts';
import { createLogger } from '../shared/logger.ts';
import { remainingAiMs, runWithAiDeadline } from '../ai/deadline.ts';
import type { AiService } from '../ai/service.ts';
import type {
  EngagementJobExecution,
  EngagementRepository,
  EngagementSnapshot,
} from './repository.ts';
import {
  followUpRequestClause,
  hasAmbiguousContactTime,
  isInformationalTimingQuestion,
  isNegatedFollowUpRequest,
} from './follow-up-intent.ts';
import { classifyCommunicationRestriction } from '../whatsapp/opt-out.ts';
import {
  acknowledgementResponse,
  fixedResponse,
  standaloneAcknowledgement,
} from './responses.ts';
import {
  parseCalendarFollowUpTime,
  parseRelativeFollowUpTime,
  validateFollowUpTime,
} from './follow-up-time.ts';

type AiAdvisor = Pick<
  AiService,
  'classify' | 'extract' | 'draftReply' | 'summarize' | 'qualify'
>;
type DecisionAction = 'reply' | 'clarify' | 'follow_up' | 'handoff' | 'none';
export interface EngagementPlan {
  action: DecisionAction;
  reasonCodes: string[];
  proposedText?: string;
  requestedAt?: string;
  templateId?: string;
  autoCategory?:
    'verified_answer' | 'greeting' | 'clarification' | 'customer_memory';
  citations?: Array<{ id: string; version: number }>;
  purchaseInterest?: boolean;
}

// The database independently verifies purchase evidence before writing a lead.
export function explicitPurchaseInterest(body: string): boolean {
  const text = body.normalize('NFKC').toLowerCase().replace(/’/g, "'");
  if (disqualifiesPurchaseInterest(text)) return false;
  return (
    /\b(i (am interested in|want to|would like to|want|need|am ready to|will)\s+(purchasing|buying|ordering|booking|subscribing|purchase|buy|order|book|subscribe|a subscription)|i(?:'ve| have) decided to (purchase|buy|subscribe)|please\s+(help me\s+)?(purchase|buy|order|book|subscribe)|sign me up)\b/.test(
      text,
    ) ||
    /(?:main|maine|mujhe) .*(?:kharidna|kharidne|subscribe|purchase).*(?:chahta|chahti|chahata|chahati|hai|hoon|hun|liya)/.test(
      text,
    ) ||
    /(?:मैं|मैंने|मुझे).*(?:खरीदना चाहता|खरीदना चाहती|खरीदने का फैसला|खरीदूंगा|खरीदूँगा|खरीदूंगी|खरीदूँगी)/.test(
      text,
    )
  );
}

function disqualifiesPurchaseInterest(body: string): boolean {
  return /["“”]|(?:^|\s)'|\b(not|never|don't|do not|no longer|cancel|refund|complaint|maybe|perhaps|considering|thinking about|if|would(?!\s+like\s+to\b)|could|might|hypothetical|said|says|quoted|nahi|nahin|agar|shayad)\b|नहीं|नही|अगर|शायद|कहा|\b(do i|should i)\b|\bcan i\s+(buy|purchase|order|subscribe|book)\b/i.test(
    body,
  );
}

export function salesAssistanceRequest(body: string): boolean {
  return (
    /\b(payment|registration|activation|register|activate)\b|भुगतान|पंजीकरण|एक्टिवेशन/i.test(
      body,
    ) &&
    /\b(can|could|please|need|want)\b.*\b(someone|somebody|help me|assist me|speak|talk)\b|मदद|madad/i.test(
      body,
    )
  );
}

const humanRequest =
  /\b(human|person|agent|representative|manager|real person|insaan|aadmi|staff)\b|इंसान|व्यक्ति|एजेंट|मैनेजर/i;
const complaint =
  /\b(complaint|complain|refund|scam|fraud|broken|damaged|terrible|unacceptable|shikayat|शिकायत)\b/i;
const sensitive =
  /\b(self harm|suicide|legal notice|lawsuit|medical emergency|threat|harass|police)\b|आत्महत्या|पुलिस/i;
const question =
  /[?？]|\b(what|where|when|how|why|price|cost|available|batao|kitna|kya|kab)\b|क्या|कब|कितना/i;

// Only an explicit feature/channel question may correct an overbroad AI support label.
// Policy gates and AI complaint/human/sensitive labels run before this check.
export function isInformationalSupportQuestion(body: string): boolean {
  const informational =
    /\b(includ(?:e|ed|es)|offer(?:ed|s)?|available|which|what|does|do|milta|milti|hai|kya)\b|मिलता|मिलती|शामिल|क्या/u.test(
      body.toLowerCase(),
    );
  const supportTopic = /\b(support|helpdesk|assistance)\b|सपोर्ट|सहायता/u.test(
    body.toLowerCase(),
  );
  const activeIssue =
    /\b(my|mine|account|login|error|issue|problem|not working|failed|cannot|can't|unable|fix|resolve|help me|mera|meri|nahi|nahin)\b|मेरा|मेरी|समस्या|दिक्कत|नहीं/u.test(
      body.toLowerCase(),
    );
  return informational && supportTopic && !activeIssue;
}

export function relevantMemory(snapshot: EngagementSnapshot) {
  const words = new Set(
    snapshot.latest?.body.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [],
  );
  const seen = new Set<string>();
  return [...snapshot.memories]
    .filter((item) => {
      if (
        ![
          'interest',
          'preference',
          'requirement',
          'budget',
          'commitment',
          'interaction',
        ].includes(item.kind)
      )
        return false;
      if (
        typeof item.value !== 'string' ||
        !item.value.trim() ||
        item.value.length > 500
      )
        return false;
      if (item.expires_at && new Date(item.expires_at).getTime() <= Date.now())
        return false;
      const terms =
        `${item.subject ?? ''} ${item.value}`
          .toLowerCase()
          .match(/[\p{L}\p{N}]{3,}/gu) ?? [];
      return (
        item.kind === 'budget' ||
        item.kind === 'preference' ||
        item.polarity === 'negative' ||
        terms.some((term) => words.has(term))
      );
    })
    .sort(
      (a, b) =>
        b.observed_at.localeCompare(a.observed_at) || a.id.localeCompare(b.id),
    )
    .filter((item) => {
      const key = `${item.kind}:${(item.subject ?? item.memory_key).toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => {
      const score = (item: EngagementSnapshot['memories'][number]) => {
        const terms =
          `${item.subject ?? ''} ${item.value}`
            .toLowerCase()
            .match(/[\p{L}\p{N}]{3,}/gu) ?? [];
        return (
          terms.filter((term) => words.has(term)).length * 4 +
          (item.polarity === 'negative' ? 3 : 0) +
          (['requirement', 'preference', 'budget'].includes(item.kind)
            ? 2
            : 0) +
          (item.source_message_id ? 1 : 0)
        );
      };
      return (
        score(b) - score(a) ||
        b.observed_at.localeCompare(a.observed_at) ||
        a.id.localeCompare(b.id)
      );
    })
    .slice(0, 8)
    .map((item) => ({
      kind: item.kind,
      value: item.value as string,
      ...(item.subject ? { subject: item.subject } : {}),
      ...(item.polarity ? { polarity: item.polarity } : {}),
      ...(item.source_message_id
        ? { sourceMessageId: item.source_message_id }
        : {}),
    }));
}

export function policyGate(
  snapshot: EngagementSnapshot,
  mode: 'mock' | 'live',
): EngagementPlan | null {
  if (!snapshot.latest)
    return { action: 'none', reasonCodes: ['NO_INBOUND_MESSAGE'] };
  if (snapshot.conversationStatus !== 'open')
    return { action: 'none', reasonCodes: ['CONVERSATION_CLOSED'] };
  if (snapshot.automationMode === 'human')
    return { action: 'none', reasonCodes: ['HUMAN_TAKEOVER'] };
  if (
    snapshot.customerStatus !== 'active' ||
    (mode === 'mock' && !snapshot.isTest) ||
    (mode === 'live' && snapshot.isTest)
  )
    return { action: 'none', reasonCodes: ['CUSTOMER_INELIGIBLE'] };
  if (
    classifyCommunicationRestriction(snapshot.latest.body) === 'global_opt_out'
  )
    return { action: 'none', reasonCodes: ['CONSENT_REQUIRED'] };
  if (
    classifyCommunicationRestriction(snapshot.latest.body) ===
    'marketing_opt_out'
  )
    return { action: 'none', reasonCodes: ['MARKETING_RESTRICTED'] };
  if (
    classifyCommunicationRestriction(snapshot.latest.body) === 'marketing_hold'
  )
    return { action: 'handoff', reasonCodes: ['MARKETING_RESTRICTION_REVIEW'] };
  if (snapshot.openComplaint)
    return { action: 'handoff', reasonCodes: ['UNRESOLVED_COMPLAINT'] };
  if (
    humanRequest.test(snapshot.latest.body) ||
    salesAssistanceRequest(snapshot.latest.body)
  )
    return { action: 'handoff', reasonCodes: ['HUMAN_REQUEST'] };
  if (
    complaint.test(snapshot.latest.body) &&
    !(
      /\brefund\b/i.test(snapshot.latest.body) &&
      !/\b(complaint|complain|scam|fraud|broken|damaged|terrible|unacceptable|shikayat)\b/i.test(
        snapshot.latest.body,
      ) &&
      isInformationalTimingQuestion(snapshot.latest.body)
    )
  )
    return { action: 'handoff', reasonCodes: ['COMPLAINT'] };
  if (sensitive.test(snapshot.latest.body))
    return { action: 'handoff', reasonCodes: ['SENSITIVE_CONVERSATION'] };
  if (snapshot.latest.messageType !== 'text')
    return { action: 'handoff', reasonCodes: ['UNSUPPORTED_MESSAGE'] };
  if (snapshot.consent !== 'granted')
    return { action: 'none', reasonCodes: ['CONSENT_REQUIRED'] };
  return null;
}

function safeFollowUpContext(value: string | undefined) {
  const trimmed = value?.trim() ?? '';
  return trimmed.length <= 80 &&
    /^[\p{L}\p{N}][\p{L}\p{N} .,/-]*$/u.test(trimmed)
    ? trimmed
    : 'your enquiry';
}

export class EngagementService {
  private readonly repository: EngagementRepository;
  private readonly ai: AiAdvisor;
  private readonly options: {
    mode: 'mock' | 'live';
    followUpTemplateId?: string;
    cooldownHours: number;
    dailyLimit: number;
    liveEnabled: boolean;
    businessAccountId?: string;
    autoReplyEnabled?: boolean;
    pipelineTimeoutMs?: number;
  };
  private readonly now: () => Date;
  constructor(
    repository: EngagementRepository,
    ai: AiAdvisor,
    options: {
      mode: 'mock' | 'live';
      followUpTemplateId?: string;
      cooldownHours: number;
      dailyLimit: number;
      liveEnabled: boolean;
      businessAccountId?: string;
      autoReplyEnabled?: boolean;
      pipelineTimeoutMs?: number;
    },
    now: () => Date = () => new Date(),
  ) {
    this.repository = repository;
    this.ai = ai;
    this.options = options;
    this.now = now;
  }

  async process(conversationId: string, execution?: EngagementJobExecution) {
    const deadlineAt = Date.now() + (this.options.pipelineTimeoutMs ?? 120_000);
    const snapshot = await this.repository.snapshot(conversationId);
    if (!snapshot.latest)
      throw new HttpError(409, 'NO_CONTEXT', 'No inbound message to process');
    if (execution && snapshot.latest.id !== execution.sourceMessageId)
      throw new HttpError(
        409,
        'STALE_MESSAGE',
        'A newer inbound message exists',
      );
    const gate = policyGate(snapshot, this.options.mode);
    let plan: EngagementPlan;
    if (gate) plan = gate;
    else if (this.options.mode === 'live' && !this.options.liveEnabled)
      plan = { action: 'none', reasonCodes: ['LIVE_ENGAGEMENT_DISABLED'] };
    else {
      try {
        plan = await runWithAiDeadline(
          deadlineAt,
          () => this.advise(snapshot),
          execution?.signal,
        );
      } catch (error) {
        createLogger()('warn', 'engagement_ai_unavailable', {
          operation: 'pipeline',
          category:
            error instanceof AiProviderError ? error.code : 'INTERNAL_FAILURE',
          providerStatus:
            error instanceof AiProviderError ? (error.status ?? 0) : 0,
        });
        plan = { action: 'handoff', reasonCodes: ['AI_UNAVAILABLE'] };
      }
    }
    if (
      !gate &&
      plan.action !== 'none' &&
      plan.purchaseInterest === undefined &&
      snapshot.consent === 'granted'
    )
      plan.purchaseInterest = explicitPurchaseInterest(snapshot.latest.body);
    if (
      plan.action === 'handoff' &&
      !plan.reasonCodes.includes('AI_UNAVAILABLE')
    ) {
      try {
        const summary = await runWithAiDeadline(
          deadlineAt,
          () => this.ai.summarize(conversationId),
          execution?.signal,
        );
        plan.proposedText = summary.summary.slice(0, 1200);
        await this.repository.saveMemory({
          customerId: snapshot.customerId,
          kind: 'summary',
          value: summary.summary.slice(0, 1200),
          sourceMessageId: snapshot.latest.id,
          evidenceMessageIds: summary.evidenceMessageIds,
          observedAt: snapshot.latest.createdAt,
        });
      } catch {
        plan.proposedText = 'Customer needs review by a human agent.';
      }
    }
    if (execution?.signal?.aborted)
      throw new HttpError(409, 'LEASE_LOST', 'Engagement lease lost');
    const current = await this.repository.snapshot(conversationId);
    if (
      current.version !== snapshot.version ||
      current.latest?.id !== snapshot.latest.id ||
      current.consent !== snapshot.consent ||
      current.automationMode !== snapshot.automationMode ||
      current.conversationStatus !== snapshot.conversationStatus ||
      current.customerStatus !== snapshot.customerStatus
    )
      throw new HttpError(409, 'STATE_CONFLICT', 'Engagement state changed');
    if (execution?.signal?.aborted)
      throw new HttpError(409, 'LEASE_LOST', 'Engagement lease lost');
    if (
      plan.reasonCodes.some((code) => code.startsWith('CUSTOMER_MEMORY_')) &&
      memoryRecall(current, this.now())?.proposedText !== plan.proposedText
    )
      throw new HttpError(409, 'STATE_CONFLICT', 'Customer memory changed');
    const decision = await this.repository.apply({
      conversationId,
      sourceMessageId: snapshot.latest.id,
      expectedVersion: snapshot.version,
      action: plan.action,
      reasonCodes: plan.reasonCodes,
      proposedText: plan.proposedText,
      requestedAt: plan.requestedAt,
      templateId: plan.templateId,
      mode: this.options.mode,
      businessAccountId: this.options.businessAccountId,
      execution,
      autoEnabled:
        this.options.autoReplyEnabled === true &&
        !!execution &&
        !!plan.autoCategory,
      autoCategory: plan.autoCategory,
      citations: plan.citations,
      purchaseInterest: plan.purchaseInterest,
    });
    if (execution) {
      if (plan.purchaseInterest) {
        try {
          const outcome = await this.repository.leadOutcomeForDecision(
            (decision as { id: string }).id,
            snapshot.customerId,
          );
          createLogger()('info', 'engagement_lead_outcome', {
            detected: true,
            outcome,
          });
        } catch {
          createLogger()('warn', 'engagement_lead_outcome', {
            detected: true,
            outcome: 'unavailable',
          });
        }
      } else {
        createLogger()('info', 'engagement_lead_outcome', {
          detected: false,
          outcome: 'skipped_no_explicit_evidence',
        });
      }
    }
    if (
      execution &&
      Date.now() < deadlineAt &&
      plan.purchaseInterest &&
      decision &&
      typeof decision === 'object' &&
      'id' in decision &&
      typeof decision.id === 'string'
    ) {
      try {
        const leadId = await this.repository.leadForDecision(decision.id);
        if (leadId) {
          const suggestion = await runWithAiDeadline(
            deadlineAt,
            () => this.ai.qualify(leadId),
            execution.signal,
          );
          await this.repository.qualifyLead({
            leadId,
            sourceMessageId: snapshot.latest.id,
            intent: suggestion.purchaseIntent,
            status: suggestion.suggestedStatus ?? 'new',
            evidenceMessageIds: suggestion.evidenceMessageIds,
          });
        }
      } catch {
        // The evidence-backed lead is durable; qualification remains advisory.
      }
    }
    return decision;
  }

  async refreshMemory(conversationId: string) {
    const snapshot = await this.repository.snapshot(conversationId);
    if (!snapshot.latest)
      throw new HttpError(409, 'NO_CONTEXT', 'No inbound message to summarize');
    const [extraction, summary] = await Promise.all([
      this.ai.extract(conversationId),
      this.ai.summarize(conversationId),
    ]);
    let stored = 0;
    for (const item of extraction.items) {
      if (
        ![
          'preference',
          'commitment',
          'interest',
          'requirement',
          'budget',
          'follow_up_time',
          'interaction',
        ].includes(item.kind)
      )
        continue;
      await this.repository.saveMemory({
        customerId: snapshot.customerId,
        kind: item.kind,
        value: item.value,
        sourceMessageId: item.sourceMessageId,
        observedAt: snapshot.latest.createdAt,
        subject: item.subject,
        polarity: item.polarity,
      });
      stored++;
    }
    await this.repository.saveMemory({
      customerId: snapshot.customerId,
      kind: 'summary',
      value: summary.summary,
      sourceMessageId: snapshot.latest.id,
      evidenceMessageIds: summary.evidenceMessageIds,
      observedAt: snapshot.latest.createdAt,
    });
    return { stored: stored + 1 };
  }

  private async advise(snapshot: EngagementSnapshot): Promise<EngagementPlan> {
    const conversationId = snapshot.conversationId;
    const latest = snapshot.latest!;
    const recall = memoryRecall(snapshot, this.now());
    if (recall)
      return {
        ...recall,
        ...(recall.action === 'reply'
          ? { autoCategory: 'customer_memory' as const }
          : {}),
      };
    const acknowledgementLanguage = standaloneAcknowledgement(latest.body);
    if (acknowledgementLanguage) {
      const prior = (snapshot.recentMessages ?? [])
        .filter((row) => row.createdAt < latest.createdAt)
        .slice(-4);
      const last = prior.at(-1);
      if (
        last?.direction !== 'outbound' ||
        prior.some(
          (row) =>
            row.direction === 'outbound' &&
            row.body === acknowledgementResponse(acknowledgementLanguage),
        )
      )
        return { action: 'none', reasonCodes: ['ACKNOWLEDGEMENT_CLOSING'] };
      return {
        action: 'reply',
        reasonCodes: ['SAFE_ACKNOWLEDGEMENT'],
        proposedText: acknowledgementResponse(acknowledgementLanguage),
        autoCategory: 'greeting',
      };
    }
    let operation = 'classification';
    const started = Date.now();
    try {
      const classification = await this.ai.classify(conversationId);
      const contactClause = followUpRequestClause(latest.body);
      const informationalTiming = isInformationalTimingQuestion(latest.body);
      operation = 'extraction';
      const shouldExtract =
        classification.intent === 'follow_up' || remainingAiMs() > 45_000;
      const extracted = await (
        shouldExtract
          ? runWithAiDeadline(
              Date.now() +
                (classification.intent === 'follow_up' ? 20_000 : 10_000),
              () =>
                this.ai.extract(conversationId, {
                  referenceTimestamp: latest.createdAt,
                  timezone: snapshot.timezone,
                }),
            )
          : Promise.resolve({ items: [] })
      ).catch((error: unknown) => {
        createLogger()('warn', 'engagement_optional_ai_failed', {
          operation: 'extraction',
          category:
            error instanceof AiProviderError
              ? error.code
              : error instanceof HttpError
                ? error.code
                : 'INTERNAL_FAILURE',
          providerStatus:
            error instanceof AiProviderError ? (error.status ?? 0) : 0,
          durationMs: Date.now() - started,
        });
        return { items: [] };
      });
      operation = 'memory_persistence';
      const items = extracted.items.filter(
        (item) =>
          item.sourceMessageId === latest.id &&
          [
            'preference',
            'commitment',
            'interest',
            'requirement',
            'budget',
            ...(contactClause ? ['follow_up_time'] : []),
            'interaction',
          ].includes(item.kind),
      );
      const purchaseInterest =
        !items.some(
          (item) => item.kind === 'interest' && item.polarity === 'negative',
        ) && explicitPurchaseInterest(latest.body);
      for (const item of items)
        await this.repository.saveMemory({
          customerId: snapshot.customerId,
          kind: item.kind,
          value: item.value,
          sourceMessageId: item.sourceMessageId,
          observedAt: latest.createdAt,
          subject: item.subject,
          polarity: item.polarity,
        });
      const now = this.now();
      const reference = new Date(latest.createdAt);
      const deterministic =
        contactClause && !hasAmbiguousContactTime(contactClause)
          ? (parseRelativeFollowUpTime(contactClause, reference) ??
            parseCalendarFollowUpTime(
              contactClause,
              reference,
              snapshot.timezone ?? 'Asia/Kolkata',
            ))
          : null;
      const requested = deterministic
        ? validateFollowUpTime(deterministic, now)
        : null;
      if (classification.intent === 'human_request')
        return {
          action: 'handoff',
          reasonCodes: ['AI_HUMAN_REQUEST'],
          purchaseInterest,
        };
      if (classification.intent === 'complaint' && !informationalTiming)
        return { action: 'handoff', reasonCodes: ['AI_COMPLAINT'] };
      if (classification.intent === 'sensitive')
        return { action: 'handoff', reasonCodes: ['AI_SENSITIVE'] };
      if (classification.intent === 'unsupported')
        return {
          action: 'handoff',
          reasonCodes: ['UNSUPPORTED_BUSINESS_QUERY'],
          purchaseInterest,
        };
      if (!informationalTiming && isNegatedFollowUpRequest(latest.body))
        return { action: 'none', reasonCodes: ['FOLLOW_UP_DECLINED'] };
      if (requested) {
        if (!this.options.followUpTemplateId)
          return {
            action: 'handoff',
            reasonCodes: ['FOLLOW_UP_TEMPLATE_MISSING'],
          };
        const context = safeFollowUpContext(
          items.find((item) =>
            ['requirement', 'interest', 'commitment'].includes(item.kind),
          )?.value,
        );
        return {
          action: 'follow_up',
          reasonCodes: ['CUSTOMER_REQUESTED_TIME'],
          requestedAt: requested,
          templateId: this.options.followUpTemplateId,
          proposedText: context?.slice(0, 300),
          purchaseInterest,
        };
      }
      operation = 'classification';
      // Self-reported confidence is not calibrated, but a low value is sufficient
      // reason to avoid autonomous sending. Staff drafts retain legacy behavior.
      if (this.options.autoReplyEnabled && classification.confidence < 0.8)
        return {
          action: 'handoff',
          reasonCodes: ['LOW_CONFIDENCE'],
          purchaseInterest,
        };
      if (
        contactClause ||
        (classification.intent === 'follow_up' && !informationalTiming)
      )
        return {
          action: 'clarify',
          reasonCodes: [
            contactClause
              ? 'FOLLOW_UP_TIME_UNCLEAR'
              : 'FOLLOW_UP_INTENT_UNCLEAR',
          ],
          purchaseInterest,
          // The database only authorizes the existing precise-time clarification.
          ...(contactClause ? { autoCategory: 'clarification' as const } : {}),
          proposedText: fixedResponse(
            contactClause ? 'follow_up_time' : 'follow_up_intent',
            classification.language,
            snapshot,
          ),
        };
      if (
        classification.intent === 'support' &&
        !isInformationalSupportQuestion(latest.body) &&
        !informationalTiming
      )
        return { action: 'handoff', reasonCodes: ['SUPPORT_QUERY'] };
      if (
        classification.intent === 'greeting' &&
        /^\s*(hi|hello|hey|namaste|नमस्ते|नमस्कार)[!. ]*\s*$/i.test(latest.body)
      ) {
        const proposedText = fixedResponse(
          'greeting',
          classification.language,
          snapshot,
        );
        return {
          action: 'reply',
          reasonCodes: ['SAFE_GREETING'],
          proposedText,
          autoCategory: 'greeting',
        };
      }
      operation = 'draft';
      const { memory, amount } = asksRecommendationReason(latest.body)
        ? recommendationMemory(snapshot, this.now())
        : { memory: relevantMemory(snapshot), amount: undefined };
      const draft = await this.ai.draftReply(
        conversationId,
        memory,
        classification,
        amount,
      );
      if (
        draft.kind === 'handoff' ||
        (question.test(latest.body) && draft.sources.length === 0)
      )
        return {
          action: 'handoff',
          reasonCodes: [
            'KNOWLEDGE_UNAVAILABLE',
            draft.knowledgeStatus === 'no_relevant_verified_knowledge'
              ? 'NO_RELEVANT_VERIFIED_KNOWLEDGE'
              : draft.knowledgeStatus === 'conflicting_verified_knowledge'
                ? 'CONFLICTING_VERIFIED_KNOWLEDGE'
                : draft.kind === 'handoff'
                  ? 'PROVIDER_GENERATED_HANDOFF'
                  : 'INSUFFICIENT_CITED_EVIDENCE',
          ],
          purchaseInterest,
        };
      if (unsupportedActionPromise(draft.draftText))
        return {
          action: 'handoff',
          reasonCodes: ['UNSUPPORTED_ACTION_PROMISE'],
          purchaseInterest,
        };
      if (draft.kind === 'answer' && draft.sources.length > 0)
        return {
          action: 'reply',
          reasonCodes: ['VERIFIED_ANSWER'],
          proposedText: draft.draftText,
          autoCategory: 'verified_answer',
          citations: draft.sources.map((source) => ({
            id: source.id,
            version: source.version,
          })),
          purchaseInterest,
        };
      return {
        action: 'clarify',
        reasonCodes: ['MORE_DETAIL_NEEDED'],
        proposedText: draft.draftText,
        purchaseInterest,
      };
    } catch (error) {
      const category =
        error instanceof AiProviderError
          ? error.code
          : error instanceof HttpError && error.code === 'AI_MALFORMED_RESPONSE'
            ? 'AI_MALFORMED_RESPONSE'
            : 'INTERNAL_FAILURE';
      createLogger()('warn', 'engagement_ai_unavailable', {
        operation,
        category,
        providerStatus:
          error instanceof AiProviderError ? (error.status ?? 0) : 0,
        durationMs: Date.now() - started,
      });
      return { action: 'handoff', reasonCodes: ['AI_UNAVAILABLE'] };
    }
  }
}

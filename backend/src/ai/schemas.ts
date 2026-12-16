import { z } from 'zod';
import { languageSchema } from '../knowledge/validation.ts';

const messageId = z.uuid();
export const intentOutput = z.strictObject({
  intent: z.enum([
    'pricing',
    'product',
    'availability',
    'support',
    'complaint',
    'human_request',
    'follow_up',
    'sensitive',
    'unsupported',
    'purchase',
    'greeting',
    'other',
  ]),
  language: languageSchema,
  confidence: z.number().min(0).max(1),
  rationale: z.string().trim().min(1).max(500),
  evidenceMessageIds: z.array(messageId).max(8),
});
export const replyOutput = z.strictObject({
  kind: z.enum(['answer', 'clarify', 'handoff']),
  language: languageSchema,
  text: z.string().trim().min(1).max(1200),
  citationIds: z.array(z.uuid()).max(6),
});
export const summaryOutput = z.strictObject({
  summary: z.string().trim().min(1).max(2000),
  keyPoints: z.array(z.string().trim().min(1).max(300)).max(8),
  openQuestions: z.array(z.string().trim().min(1).max(300)).max(8),
  evidenceMessageIds: z.array(messageId).max(20),
});
export const extractionOutput = z.strictObject({
  items: z
    .array(
      z.strictObject({
        kind: z.enum([
          'preference',
          'commitment',
          'contact_detail',
          'interest',
          'requirement',
          'budget',
          'follow_up_time',
          'interaction',
          'other',
        ]),
        value: z.string().trim().min(1).max(500),
        subject: z
          .string()
          .trim()
          .min(2)
          .max(80)
          .regex(/^[\p{L}\p{N} _-]+$/u),
        polarity: z.enum(['positive', 'negative', 'neutral']),
        sourceMessageId: messageId,
      }),
    )
    .max(12),
});
export const qualificationOutput = z.strictObject({
  purchaseIntent: z.enum(['unknown', 'low', 'medium', 'high']),
  suggestedStatus: z.enum(['new', 'contacted', 'qualified']),
  rationale: z.string().trim().min(1).max(500),
  evidenceMessageIds: z.array(messageId).max(8),
});

const stringArray = { type: 'array', items: { type: 'string' } };
const schema = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
export const providerSchemas = {
  intent: schema({
    intent: { type: 'string', enum: intentOutput.shape.intent.options },
    language: { type: 'string', enum: languageSchema.options },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    rationale: { type: 'string' },
    evidenceMessageIds: stringArray,
  }),
  reply: schema({
    kind: { type: 'string', enum: replyOutput.shape.kind.options },
    language: { type: 'string', enum: languageSchema.options },
    text: { type: 'string' },
    citationIds: stringArray,
  }),
  summary: schema({
    summary: { type: 'string' },
    keyPoints: stringArray,
    openQuestions: stringArray,
    evidenceMessageIds: stringArray,
  }),
  extraction: schema({
    items: {
      type: 'array',
      items: schema({
        kind: {
          type: 'string',
          enum: [
            'preference',
            'commitment',
            'contact_detail',
            'interest',
            'requirement',
            'budget',
            'follow_up_time',
            'interaction',
            'other',
          ],
        },
        value: { type: 'string' },
        subject: { type: 'string' },
        polarity: { type: 'string', enum: ['positive', 'negative', 'neutral'] },
        sourceMessageId: { type: 'string' },
      }),
    },
  }),
  qualification: schema({
    purchaseIntent: {
      type: 'string',
      enum: qualificationOutput.shape.purchaseIntent.options,
    },
    suggestedStatus: {
      type: 'string',
      enum: qualificationOutput.shape.suggestedStatus.options,
    },
    rationale: { type: 'string' },
    evidenceMessageIds: stringArray,
  }),
} as const;

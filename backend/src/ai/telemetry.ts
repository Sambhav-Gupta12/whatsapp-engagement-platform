import { AsyncLocalStorage } from 'node:async_hooks';

export interface TokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  cachedInputTokens: number | null;
  thinkingTokens: number | null;
  toolInputTokens: number | null;
}

export interface AiAttempt {
  operation: string;
  model: string;
  temperature: number;
  maxOutputTokens: number;
  attempt: number;
  requestCount: 1;
  latencyMs: number;
  providerStatus: number | null;
  failureCategory: string | null;
  correction: boolean;
  tokenUsage: TokenUsage | null;
}

const collector = new AsyncLocalStorage<(attempt: AiAttempt) => void>();
export interface AiValidationEvent {
  operation: 'reply';
  stage: 'schema' | 'language' | 'citation' | 'url' | 'number' | 'action';
  code: string;
  path: string;
  correction: boolean;
  providerRequestSucceeded: boolean;
  proposedReplyRejected: true;
  evidenceArticleIds: string[];
}
const validationCollector = new AsyncLocalStorage<
  (event: AiValidationEvent) => void
>();

export function withAiValidationTelemetry<T>(
  record: (event: AiValidationEvent) => void,
  operation: () => Promise<T>,
): Promise<T> {
  return validationCollector.run(record, operation);
}

export function recordAiValidation(event: AiValidationEvent): void {
  validationCollector.getStore()?.(event);
}

export function withAiTelemetry<T>(
  record: (attempt: AiAttempt) => void,
  operation: () => Promise<T>,
): Promise<T> {
  return collector.run(record, operation);
}

export function recordAiAttempt(attempt: AiAttempt): void {
  collector.getStore()?.(attempt);
}

export function mapTokenUsage(value: unknown): TokenUsage | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const count = (key: string): number | null =>
    typeof row[key] === 'number' &&
    Number.isSafeInteger(row[key]) &&
    (row[key] as number) >= 0
      ? (row[key] as number)
      : null;
  return {
    inputTokens: count('promptTokenCount'),
    outputTokens: count('candidatesTokenCount'),
    totalTokens: count('totalTokenCount'),
    cachedInputTokens: count('cachedContentTokenCount'),
    thinkingTokens: count('thoughtsTokenCount'),
    toolInputTokens: count('toolUsePromptTokenCount'),
  };
}

export function aggregateTokenUsage(attempts: AiAttempt[]): TokenUsage | null {
  const values = attempts
    .map((attempt) => attempt.tokenUsage)
    .filter((value): value is TokenUsage => value !== null);
  if (!values.length) return null;
  const sum = (key: keyof TokenUsage): number | null => {
    const present = values.map((value) => value[key]);
    return present.length === attempts.length &&
      present.every((value) => value !== null)
      ? present.reduce<number>((total, value) => total + (value ?? 0), 0)
      : null;
  };
  return {
    inputTokens: sum('inputTokens'),
    outputTokens: sum('outputTokens'),
    totalTokens: sum('totalTokens'),
    cachedInputTokens: sum('cachedInputTokens'),
    thinkingTokens: sum('thinkingTokens'),
    toolInputTokens: sum('toolInputTokens'),
  };
}

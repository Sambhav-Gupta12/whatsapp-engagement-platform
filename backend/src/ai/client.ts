import {
  ApiError,
  GoogleGenAI,
  type GenerateContentParameters,
} from '@google/genai';
import { createLogger } from '../shared/logger.ts';
import { currentAiBudget } from './deadline.ts';
import { mapTokenUsage, recordAiAttempt } from './telemetry.ts';

export function retryAfterMs(
  error: unknown,
  now = Date.now(),
): number | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const provider = error as ApiError & {
    headers?: Headers;
    rawResponse?: { headers?: Headers };
    response?: { headers?: Headers };
  };
  const value =
    provider.headers?.get('retry-after') ??
    provider.rawResponse?.headers?.get('retry-after') ??
    provider.response?.headers?.get('retry-after');
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const delay = Number(trimmed) * 1000;
    return Number.isFinite(delay) ? delay : undefined;
  }
  const date = Date.parse(trimmed);
  return Number.isFinite(date) ? Math.max(0, date - now) : undefined;
}

export type AiTask =
  'intent' | 'reply' | 'summary' | 'extraction' | 'qualification';
export interface JsonGenerationRequest {
  task: AiTask;
  systemInstruction: string;
  input: unknown;
  responseJsonSchema: unknown;
  correction?: { code: string; path: string };
  singleAttempt?: boolean;
}
export interface AiJsonClient {
  generate(request: JsonGenerationRequest): Promise<unknown>;
}

export interface GenerationParameters {
  temperature: number;
  maxOutputTokens: number;
}

export const defaultGenerationParameters: Readonly<GenerationParameters> = {
  temperature: 0.1,
  maxOutputTokens: 2000,
};

export class AiProviderError extends Error {
  readonly status?: number;
  readonly code:
    | 'AI_TIMEOUT'
    | 'AI_RATE_LIMIT'
    | 'AI_PROVIDER_FAILED'
    | 'AI_MALFORMED_RESPONSE';
  constructor(
    code:
      | 'AI_TIMEOUT'
      | 'AI_RATE_LIMIT'
      | 'AI_PROVIDER_FAILED'
      | 'AI_MALFORMED_RESPONSE',
    status?: number,
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

function safeInvalidRequestDetails(error: ApiError): Record<string, string> {
  const details = (error as ApiError & { errorDetails?: unknown }).errorDetails;
  if (!Array.isArray(details)) return {};
  const allowedCodes = new Set([
    'INVALID_ARGUMENT',
    'FAILED_PRECONDITION',
    'OUT_OF_RANGE',
  ]);
  const allowedPaths = new Set([
    'model',
    'contents',
    'config.responseJsonSchema',
    'config.responseMimeType',
    'config.systemInstruction',
    'config.maxOutputTokens',
    'config.temperature',
  ]);
  for (const detail of details) {
    if (!detail || typeof detail !== 'object') continue;
    const record = detail as Record<string, unknown>;
    const providerCode =
      typeof record.reason === 'string' && allowedCodes.has(record.reason)
        ? record.reason
        : undefined;
    const fieldPath =
      typeof record.field === 'string' && allowedPaths.has(record.field)
        ? record.field
        : undefined;
    if (providerCode || fieldPath)
      return {
        ...(providerCode ? { providerCode } : {}),
        ...(fieldPath ? { fieldPath } : {}),
      };
  }
  return {};
}

export class GeminiJsonClient implements AiJsonClient {
  private readonly generateContent: (
    request: GenerateContentParameters,
  ) => Promise<{ text?: string; usageMetadata?: unknown }>;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly attempts: number;
  private readonly replyParameters: Readonly<GenerationParameters>;
  constructor(
    model: string,
    apiKey: string,
    timeoutMs: number,
    generateContent?: (
      request: GenerateContentParameters,
    ) => Promise<{ text?: string; usageMetadata?: unknown }>,
    attempts = 3,
    replyParameters: Readonly<GenerationParameters> = defaultGenerationParameters,
  ) {
    if (
      !Number.isFinite(replyParameters.temperature) ||
      replyParameters.temperature < 0 ||
      replyParameters.temperature > 2 ||
      !Number.isSafeInteger(replyParameters.maxOutputTokens) ||
      replyParameters.maxOutputTokens < 1
    )
      throw new Error('Invalid reply generation parameters');
    this.model = model;
    this.timeoutMs = timeoutMs;
    this.attempts = attempts;
    this.replyParameters = { ...replyParameters };
    const sdk = new GoogleGenAI({ apiKey });
    this.generateContent =
      generateContent ?? ((request) => sdk.models.generateContent(request));
  }

  async generate(request: JsonGenerationRequest): Promise<unknown> {
    const parameters =
      request.task === 'reply'
        ? this.replyParameters
        : defaultGenerationParameters;
    let response: { text?: string; usageMetadata?: unknown } | undefined;
    const deadline = Math.min(
      Date.now() + 90_000,
      currentAiBudget()?.deadlineAt ?? Infinity,
    );
    const maxAttempts = request.singleAttempt
      ? 1
      : request.task === 'reply'
        ? Math.max(1, this.attempts - 1)
        : this.attempts;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const started = Date.now();
      const timeout = Math.min(this.timeoutMs, deadline - started);
      if (timeout <= 0) throw new AiProviderError('AI_TIMEOUT');
      try {
        const signal = currentAiBudget()?.signal;
        response = await this.generateContent({
          model: this.model,
          contents: JSON.stringify({
            task: request.task,
            data: request.input,
            correction: request.correction,
          }),
          config: {
            systemInstruction: request.systemInstruction,
            responseMimeType: 'application/json',
            responseJsonSchema: request.responseJsonSchema,
            temperature: parameters.temperature,
            maxOutputTokens: parameters.maxOutputTokens,
            httpOptions: {
              timeout,
              retryOptions: { attempts: 1 },
            },
            abortSignal: signal
              ? AbortSignal.any([AbortSignal.timeout(timeout), signal])
              : AbortSignal.timeout(timeout),
          },
        });
        createLogger()('info', 'ai_operation', {
          operation: request.task,
          model: this.model,
          attempt,
          category: 'success',
          providerStatus: 200,
          durationMs: Date.now() - started,
          temperature: parameters.temperature,
          maxOutputTokens: parameters.maxOutputTokens,
          correction: !!request.correction,
          tokenUsage: JSON.stringify(mapTokenUsage(response.usageMetadata)),
        });
        recordAiAttempt({
          operation: request.task,
          model: this.model,
          temperature: parameters.temperature,
          maxOutputTokens: parameters.maxOutputTokens,
          attempt,
          requestCount: 1,
          latencyMs: Date.now() - started,
          providerStatus: 200,
          failureCategory: null,
          correction: !!request.correction,
          tokenUsage: mapTokenUsage(response.usageMetadata),
        });
        break;
      } catch (error) {
        const status = error instanceof ApiError ? error.status : 0;
        const category =
          status === 400
            ? 'invalid_request'
            : status === 429
              ? 'rate_limited'
              : status === 504 ||
                  status === 408 ||
                  (error instanceof Error && /timeout|abort/i.test(error.name))
                ? 'provider_timeout'
                : status === 401 || status === 403
                  ? 'invalid_configuration'
                  : 'provider_unavailable';
        createLogger()('warn', 'ai_operation', {
          operation: request.task,
          model: this.model,
          attempt,
          category,
          providerStatus: status,
          ...(status === 400 && error instanceof ApiError
            ? safeInvalidRequestDetails(error)
            : {}),
          durationMs: Date.now() - started,
          temperature: parameters.temperature,
          maxOutputTokens: parameters.maxOutputTokens,
          correction: !!request.correction,
          tokenUsage: 'unavailable',
        });
        recordAiAttempt({
          operation: request.task,
          model: this.model,
          temperature: parameters.temperature,
          maxOutputTokens: parameters.maxOutputTokens,
          attempt,
          requestCount: 1,
          latencyMs: Date.now() - started,
          providerStatus: status || null,
          failureCategory: category,
          correction: !!request.correction,
          tokenUsage: null,
        });
        const transient =
          error instanceof ApiError
            ? [408, 503, 504, 529].includes(status) ||
              (status === 429 &&
                !/quota|daily|per day|billing/i.test(error.message))
            : error instanceof Error &&
              /abort|timeout|fetch|network|ECONNRESET|ETIMEDOUT|EAI_AGAIN/i.test(
                `${error.name} ${error.message}`,
              );
        if (transient && attempt < maxAttempts) {
          const delay = Math.max(
            250 * 2 ** (attempt - 1) * (0.5 + Math.random()),
            retryAfterMs(error) ?? 0,
          );
          if (delay < deadline - Date.now()) {
            const waitSignal = currentAiBudget()?.signal;
            await new Promise<void>((resolve, reject) => {
              if (waitSignal?.aborted) {
                reject(new AiProviderError('AI_TIMEOUT'));
                return;
              }
              const timer = setTimeout(() => {
                waitSignal?.removeEventListener('abort', onAbort);
                resolve();
              }, delay);
              const onAbort = () => {
                clearTimeout(timer);
                reject(new AiProviderError('AI_TIMEOUT'));
              };
              waitSignal?.addEventListener('abort', onAbort, { once: true });
            });
            continue;
          }
        }
        if (error instanceof ApiError) {
          if (error.status === 429)
            throw new AiProviderError('AI_RATE_LIMIT', 429);
          if (error.status === 408 || error.status === 504)
            throw new AiProviderError('AI_TIMEOUT', error.status);
          throw new AiProviderError('AI_PROVIDER_FAILED', error.status);
        }
        if (error instanceof Error && /timeout|abort/i.test(error.name))
          throw new AiProviderError('AI_TIMEOUT');
        throw new AiProviderError('AI_PROVIDER_FAILED');
      }
    }
    let rawText: string | undefined;
    try {
      rawText = response?.text;
    } catch {
      createLogger()('warn', 'ai_validation_failed', {
        operation: request.task,
        code: 'RESPONSE_TEXT_UNAVAILABLE',
        path: '$',
      });
      throw new AiProviderError('AI_MALFORMED_RESPONSE');
    }
    if (!rawText || rawText.length > 20000) {
      createLogger()('warn', 'ai_validation_failed', {
        operation: request.task,
        code: rawText ? 'RESPONSE_TOO_LARGE' : 'RESPONSE_EMPTY',
        path: '$',
      });
      throw new AiProviderError('AI_MALFORMED_RESPONSE');
    }
    try {
      return JSON.parse(rawText) as unknown;
    } catch {
      createLogger()('warn', 'ai_validation_failed', {
        operation: request.task,
        code: 'JSON_INVALID',
        path: '$',
      });
      throw new AiProviderError('AI_MALFORMED_RESPONSE');
    }
  }
}

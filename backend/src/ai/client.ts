import {
  ApiError,
  GoogleGenAI,
  type GenerateContentParameters,
} from '@google/genai';

export type AiTask =
  'intent' | 'reply' | 'summary' | 'extraction' | 'qualification';
export interface JsonGenerationRequest {
  task: AiTask;
  systemInstruction: string;
  input: unknown;
  responseJsonSchema: unknown;
}
export interface AiJsonClient {
  generate(request: JsonGenerationRequest): Promise<unknown>;
}

export class AiProviderError extends Error {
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
  ) {
    super(code);
    this.code = code;
  }
}

export class GeminiJsonClient implements AiJsonClient {
  private readonly generateContent: (
    request: GenerateContentParameters,
  ) => Promise<{ text?: string }>;
  private readonly model: string;
  private readonly timeoutMs: number;
  constructor(
    model: string,
    apiKey: string,
    timeoutMs: number,
    generateContent?: (
      request: GenerateContentParameters,
    ) => Promise<{ text?: string }>,
  ) {
    this.model = model;
    this.timeoutMs = timeoutMs;
    const sdk = new GoogleGenAI({ apiKey });
    this.generateContent =
      generateContent ?? ((request) => sdk.models.generateContent(request));
  }

  async generate(request: JsonGenerationRequest): Promise<unknown> {
    let response;
    try {
      response = await this.generateContent({
        model: this.model,
        contents: JSON.stringify({ task: request.task, data: request.input }),
        config: {
          systemInstruction: request.systemInstruction,
          responseMimeType: 'application/json',
          responseJsonSchema: request.responseJsonSchema,
          temperature: 0.1,
          maxOutputTokens: 2000,
          httpOptions: {
            timeout: this.timeoutMs,
            retryOptions: { attempts: 1 },
          },
          abortSignal: AbortSignal.timeout(this.timeoutMs),
        },
      });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 429) throw new AiProviderError('AI_RATE_LIMIT');
        if (error.status === 408 || error.status === 504)
          throw new AiProviderError('AI_TIMEOUT');
      }
      if (error instanceof Error && /timeout|abort/i.test(error.name))
        throw new AiProviderError('AI_TIMEOUT');
      throw new AiProviderError('AI_PROVIDER_FAILED');
    }
    let rawText: string | undefined;
    try {
      rawText = response.text;
    } catch {
      throw new AiProviderError('AI_MALFORMED_RESPONSE');
    }
    if (!rawText || rawText.length > 20000)
      throw new AiProviderError('AI_MALFORMED_RESPONSE');
    try {
      return JSON.parse(rawText) as unknown;
    } catch {
      throw new AiProviderError('AI_MALFORMED_RESPONSE');
    }
  }
}

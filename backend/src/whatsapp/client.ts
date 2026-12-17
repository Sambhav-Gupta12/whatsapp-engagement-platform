import { z } from 'zod';

const sendResponse = z.object({
  messages: z.array(z.object({ id: z.string().min(1) })).min(1),
});
const templateResponse = z.object({
  data: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      language: z.string().min(1),
      category: z.string().min(1),
      status: z.string().min(1),
      components: z.array(z.unknown()),
    }),
  ),
  paging: z
    .object({
      cursors: z.object({ after: z.string().optional() }).optional(),
      next: z.string().optional(),
    })
    .optional(),
});

export interface WhatsAppClient {
  sendText(phoneNumberId: string, to: string, body: string): Promise<string>;
  sendTemplate(
    phoneNumberId: string,
    to: string,
    name: string,
    language: string,
    components: unknown[],
  ): Promise<string>;
  getTemplates(
    businessAccountId: string,
  ): Promise<z.infer<typeof templateResponse>['data']>;
}

export class WhatsAppApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  readonly providerCode?: number;
  constructor(status: number, retryable: boolean, providerCode?: number) {
    super('WhatsApp API request failed');
    this.status = status;
    this.retryable = retryable;
    this.providerCode = providerCode;
  }
}

export class WhatsAppDispatchRejected extends Error {
  readonly code:
    | 'RECIPIENT_NOT_ALLOWLISTED'
    | 'DISPATCH_MODE_MISMATCH'
    | 'DISPATCH_ACCOUNT_MISMATCH'
    | 'INVALID_RECIPIENT';
  constructor(
    code:
      | 'RECIPIENT_NOT_ALLOWLISTED'
      | 'DISPATCH_MODE_MISMATCH'
      | 'DISPATCH_ACCOUNT_MISMATCH'
      | 'INVALID_RECIPIENT',
  ) {
    super(code);
    this.code = code;
  }
}

export class GraphWhatsAppClient implements WhatsAppClient {
  private readonly version: string;
  private readonly token: string;
  private readonly fetcher: typeof fetch;
  private readonly recipients: ReadonlySet<string> | null;
  constructor(
    version: string,
    token: string,
    fetcher: typeof fetch = fetch,
    recipients: readonly string[] | null = null,
  ) {
    this.version = version;
    this.token = token;
    this.fetcher = fetcher;
    this.recipients = recipients === null ? null : new Set(recipients);
  }

  private checkRecipient(to: string): string {
    const number = to.startsWith('+') ? to : `+${to}`;
    if (!/^\+[1-9]\d{7,14}$/.test(number))
      throw new WhatsAppDispatchRejected('INVALID_RECIPIENT');
    if (this.recipients && !this.recipients.has(number))
      throw new WhatsAppDispatchRejected('RECIPIENT_NOT_ALLOWLISTED');
    return number.slice(1);
  }

  private async request(path: string, init?: RequestInit): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetcher(
        `https://graph.facebook.com/${this.version}/${path}`,
        {
          ...init,
          headers: {
            Authorization: `Bearer ${this.token}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(10000),
        },
      );
    } catch {
      throw new WhatsAppApiError(503, true);
    }
    if (!response.ok) {
      let providerCode: number | undefined;
      try {
        const payload = (await response.json()) as {
          error?: { code?: number };
        };
        providerCode = payload.error?.code;
      } catch {
        /* Meta can return non-JSON errors. */
      }
      throw new WhatsAppApiError(
        response.status,
        response.status === 429 || response.status >= 500,
        providerCode,
      );
    }
    try {
      return await response.json();
    } catch {
      throw new WhatsAppApiError(502, true);
    }
  }

  async sendText(phoneNumberId: string, to: string, body: string) {
    to = this.checkRecipient(to);
    const result = await this.request(`${phoneNumberId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { preview_url: false, body },
      }),
    });
    const parsed = sendResponse.safeParse(result);
    if (!parsed.success) throw new WhatsAppApiError(502, true);
    return parsed.data.messages[0]!.id;
  }

  async sendTemplate(
    phoneNumberId: string,
    to: string,
    name: string,
    language: string,
    components: unknown[],
  ) {
    to = this.checkRecipient(to);
    const result = await this.request(`${phoneNumberId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'template',
        template: { name, language: { code: language }, components },
      }),
    });
    const parsed = sendResponse.safeParse(result);
    if (!parsed.success) throw new WhatsAppApiError(502, true);
    return parsed.data.messages[0]!.id;
  }

  async getTemplates(businessAccountId: string) {
    const templates: z.infer<typeof templateResponse>['data'] = [];
    let after: string | undefined;
    for (let page = 0; page < 20; page++) {
      const cursor = after ? `&after=${encodeURIComponent(after)}` : '';
      const result = await this.request(
        `${businessAccountId}/message_templates?fields=id,name,language,category,status,components&limit=100${cursor}`,
      );
      const parsed = templateResponse.safeParse(result);
      if (!parsed.success) throw new WhatsAppApiError(502, true);
      templates.push(...parsed.data.data);
      if (!parsed.data.paging?.next) return templates;
      const next = parsed.data.paging.cursors?.after;
      if (!next || next === after) throw new WhatsAppApiError(502, true);
      after = next;
    }
    throw new WhatsAppApiError(502, true);
  }
}

export class MockWhatsAppClient implements WhatsAppClient {
  async sendText() {
    return `mock-${crypto.randomUUID()}`;
  }
  async sendTemplate() {
    return `mock-${crypto.randomUUID()}`;
  }
  async getTemplates() {
    return [];
  }
}

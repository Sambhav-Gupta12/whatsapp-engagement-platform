import { z } from 'zod';

const httpOrigin = z.string().refine((value) => {
  try {
    const url = new URL(value);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.origin === value
    );
  } catch {
    return false;
  }
}, 'Expected an HTTP(S) origin without a path or trailing slash');
const e164 = z.string().regex(/^\+[1-9]\d{7,14}$/);

function isPublishableKey(value: string): boolean {
  if (/^sb_publishable_[a-zA-Z0-9_-]+$/.test(value)) return true;

  // The legacy local anon key is a JWT. Inspect only its configured key type here.
  const legacyPayload = /^[\w-]+\.([\w-]+)\.[\w-]+$/.exec(value)?.[1];
  if (!legacyPayload) return false;
  try {
    const claims: unknown = JSON.parse(
      Buffer.from(legacyPayload, 'base64url').toString('utf8'),
    );
    return (
      typeof claims === 'object' &&
      claims !== null &&
      'role' in claims &&
      claims.role === 'anon'
    );
  } catch {
    return false;
  }
}

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    HOST: z.string().trim().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((value) =>
        value.trim() ? value.split(',').map((origin) => origin.trim()) : [],
      )
      .pipe(z.array(httpOrigin)),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    SUPABASE_URL: z.preprocess(
      (value) => (value === '' ? undefined : value),
      httpOrigin.optional(),
    ),
    SUPABASE_PUBLISHABLE_KEY: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().refine(isPublishableKey).optional(),
    ),
    SUPABASE_SECRET_KEY: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z
        .string()
        .refine(
          (value) =>
            value.startsWith('sb_secret_') || isLegacyServiceKey(value),
        )
        .optional(),
    ),
    WHATSAPP_MODE: z.enum(['mock', 'live']).default('mock'),
    WHATSAPP_GRAPH_VERSION: z
      .string()
      .regex(/^v[0-9]+\.[0-9]+$/)
      .default('v27.0'),
    WHATSAPP_PHONE_NUMBER_ID: z
      .string()
      .regex(/^[0-9]+$/)
      .optional(),
    WHATSAPP_BUSINESS_ACCOUNT_ID: z
      .string()
      .regex(/^[0-9]+$/)
      .optional(),
    WHATSAPP_ACCESS_TOKEN: z.string().min(1).optional(),
    META_WEBHOOK_VERIFY_TOKEN: z.string().min(1).optional(),
    META_APP_SECRET: z.string().min(1).optional(),
    WHATSAPP_LIVE_SEND_ENABLED: z.enum(['true', 'false']).default('false'),
    WHATSAPP_LIVE_TEST_MODE: z.enum(['true', 'false']).default('false'),
    WHATSAPP_LIVE_TEST_RECIPIENTS: z
      .string()
      .default('')
      .transform((value) =>
        value === '' ? [] : value.split(',').map((number) => number.trim()),
      )
      .pipe(z.array(e164)),
    CAMPAIGN_DAILY_SEND_LIMIT: z.coerce
      .number()
      .int()
      .min(1)
      .max(1000000)
      .default(1000),
    CAMPAIGN_CUSTOMER_COOLDOWN_HOURS: z.coerce
      .number()
      .int()
      .min(0)
      .max(720)
      .default(24),
    ENGAGEMENT_FOLLOW_UP_TEMPLATE_ID: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.uuid().optional(),
    ),
    ENGAGEMENT_LIVE_SEND_ENABLED: z.enum(['true', 'false']).default('false'),
    ENGAGEMENT_AUTO_PROCESS_ENABLED: z.enum(['true', 'false']).default('false'),
    ENGAGEMENT_AUTO_REPLY_ENABLED: z.enum(['true', 'false']).default('false'),
    ENGAGEMENT_CUSTOMER_DAILY_CAP: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(3),
    ENGAGEMENT_REACTIVE_MINUTE_CAP: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(5),
    ENGAGEMENT_REACTIVE_HOUR_CAP: z.coerce
      .number()
      .int()
      .min(1)
      .max(1000)
      .default(30),
    GEMINI_API_KEY: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().min(1).optional(),
    ),
    GEMINI_MODEL: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z
        .string()
        .regex(/^[A-Za-z0-9._/-]+$/)
        .optional(),
    ),
    GEMINI_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(60000)
      .default(30000),
    ENGAGEMENT_AI_PIPELINE_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(30000)
      .max(150000)
      .default(120000),
  })
  .superRefine((env, context) => {
    if (
      env.WHATSAPP_LIVE_TEST_MODE === 'true' &&
      env.WHATSAPP_LIVE_TEST_RECIPIENTS.length === 0
    ) {
      context.addIssue({
        code: 'custom',
        path: ['WHATSAPP_LIVE_TEST_RECIPIENTS'],
        message: 'Required in restricted live testing',
      });
    }
    if (
      env.WHATSAPP_MODE === 'live' &&
      env.WHATSAPP_LIVE_TEST_MODE !== 'true' &&
      env.NODE_ENV !== 'production'
    ) {
      context.addIssue({
        code: 'custom',
        path: ['WHATSAPP_LIVE_TEST_MODE'],
        message: 'Unrestricted live operation requires production deployment',
      });
    }
    if (
      env.ENGAGEMENT_AUTO_PROCESS_ENABLED === 'true' &&
      (!env.GEMINI_API_KEY || !env.GEMINI_MODEL)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['ENGAGEMENT_AUTO_PROCESS_ENABLED'],
        message: 'Automatic processing requires Gemini configuration',
      });
    }
    if (env.GEMINI_API_KEY && !env.GEMINI_MODEL) {
      context.addIssue({
        code: 'custom',
        path: ['GEMINI_MODEL'],
        message: 'Required when Gemini is configured',
      });
    }
    if (env.WHATSAPP_MODE === 'live') {
      for (const field of [
        'WHATSAPP_PHONE_NUMBER_ID',
        'WHATSAPP_BUSINESS_ACCOUNT_ID',
        'WHATSAPP_ACCESS_TOKEN',
        'META_WEBHOOK_VERIFY_TOKEN',
        'META_APP_SECRET',
      ] as const) {
        if (!env[field])
          context.addIssue({
            code: 'custom',
            path: [field],
            message: 'Required in live mode',
          });
      }
      if (env.WHATSAPP_LIVE_SEND_ENABLED !== 'true') {
        context.addIssue({
          code: 'custom',
          path: ['WHATSAPP_LIVE_SEND_ENABLED'],
          message: 'Live mode requires explicit enablement',
        });
      }
    }
    if (
      (env.NODE_ENV === 'production' || env.SUPABASE_URL) &&
      !env.SUPABASE_PUBLISHABLE_KEY
    ) {
      context.addIssue({
        code: 'custom',
        path: ['SUPABASE_PUBLISHABLE_KEY'],
        message: 'Required',
      });
    }
    if (env.NODE_ENV === 'production' && !env.SUPABASE_SECRET_KEY) {
      context.addIssue({
        code: 'custom',
        path: ['SUPABASE_SECRET_KEY'],
        message: 'Required',
      });
    }
    if (env.SUPABASE_SECRET_KEY && !env.SUPABASE_URL) {
      context.addIssue({
        code: 'custom',
        path: ['SUPABASE_URL'],
        message: 'Required',
      });
    }
    if (
      (env.NODE_ENV === 'production' || env.SUPABASE_PUBLISHABLE_KEY) &&
      !env.SUPABASE_URL
    ) {
      context.addIssue({
        code: 'custom',
        path: ['SUPABASE_URL'],
        message: 'Required',
      });
    } else if (
      env.NODE_ENV === 'production' &&
      env.SUPABASE_URL?.startsWith('http:')
    ) {
      context.addIssue({
        code: 'custom',
        path: ['SUPABASE_URL'],
        message: 'HTTPS is required',
      });
    }
  });

function isLegacyServiceKey(value: string): boolean {
  const payload = /^[\w-]+\.([\w-]+)\.[\w-]+$/.exec(value)?.[1];
  if (!payload) return false;
  try {
    const claims: unknown = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    );
    return (
      typeof claims === 'object' &&
      claims !== null &&
      'role' in claims &&
      claims.role === 'service_role'
    );
  } catch {
    return false;
  }
}

export function readEnvironment(source: NodeJS.ProcessEnv) {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const fields = [
      ...new Set(result.error.issues.map((issue) => issue.path[0])),
    ];
    throw new Error(`Invalid environment variables: ${fields.join(', ')}`);
  }

  return result.data;
}

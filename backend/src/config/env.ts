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
  })
  .superRefine((env, context) => {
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

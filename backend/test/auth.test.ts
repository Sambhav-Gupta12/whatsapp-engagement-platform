import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import { createSupabaseStaffAuthenticator } from '../src/auth/supabase.ts';
import { readEnvironment } from '../src/config/env.ts';

const userId = 'aa000000-0000-4000-8000-000000000001';
const url = 'https://auth-test.example.invalid';
const publishableKey = 'sb_publishable_fake';
const token = 'test.header.signature';
const authRoute = '/api/v1/auth/me';
const adminRoute = '/api/v1/admin/access';

function mockSupabase(
  options: {
    role?: 'admin' | 'agent';
    userStatus?: number;
    anonymous?: boolean;
    profileStatus?: number;
  } = {},
) {
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const requestUrl = new URL(String(input));
    const headers = new Headers(init?.headers);
    expect(requestUrl.origin).toBe(url);
    expect(headers.get('apikey')).toBe(publishableKey);
    expect(headers.get('authorization')).toBe(`Bearer ${token}`);

    if (requestUrl.pathname === '/auth/v1/user') {
      const status = options.userStatus ?? 200;
      if (status !== 200) {
        return Response.json(
          { message: 'Private upstream auth error' },
          { status },
        );
      }
      return Response.json({
        id: userId,
        is_anonymous: options.anonymous ?? false,
        user_metadata: { role: 'admin' },
      });
    }

    expect(requestUrl.pathname).toBe('/rest/v1/staff_profiles');
    expect(requestUrl.searchParams.get('user_id')).toBe(`eq.${userId}`);
    expect(requestUrl.searchParams.get('status')).toBe('eq.active');
    if (options.profileStatus) {
      return Response.json(
        { message: 'Private upstream database error' },
        { status: options.profileStatus },
      );
    }
    return Response.json(
      options.role
        ? [
            {
              user_id: userId,
              display_name: 'Fictional Staff',
              role: options.role,
            },
          ]
        : [],
    );
  });

  const log = vi.fn();
  const app = createApp({
    corsOrigins: [],
    log,
    authenticateStaff: createSupabaseStaffAuthenticator({
      url,
      publishableKey,
      fetch,
    }),
  });
  return { app, fetch, log };
}

describe('staff authentication', () => {
  it('requires a bearer JWT before calling Supabase', async () => {
    const { app, fetch } = mockSupabase();
    await request(app)
      .get(authRoute)
      .expect(401)
      .expect('WWW-Authenticate', 'Bearer');
    await request(app)
      .get(authRoute)
      .set('Authorization', 'Bearer malformed')
      .expect(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rejects an invalid token without reading a profile', async () => {
    const { app, fetch } = mockSupabase({ userStatus: 403 });
    await request(app)
      .get(authRoute)
      .set('Authorization', `Bearer ${token}`)
      .expect(401)
      .expect('WWW-Authenticate', 'Bearer error="invalid_token"');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('returns the active database profile and denies admin access to an agent', async () => {
    const { app } = mockSupabase({ role: 'agent' });
    await request(app)
      .get(authRoute)
      .set('Authorization', `Bearer ${token}`)
      .expect(200, {
        staff: { userId, displayName: 'Fictional Staff', role: 'agent' },
      })
      .expect('Cache-Control', 'no-store');
    await request(app)
      .get(adminRoute)
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('allows admins to access the admin route', async () => {
    const { app } = mockSupabase({ role: 'admin' });
    await request(app)
      .get(adminRoute)
      .set('Authorization', `Bearer ${token}`)
      .expect(200, { access: 'admin' });
  });

  it('denies signed-in users without a visible active profile', async () => {
    const { app } = mockSupabase();
    await request(app)
      .get(authRoute)
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('denies anonymous Supabase Auth identities before profile lookup', async () => {
    const { app, fetch } = mockSupabase({ anonymous: true, role: 'admin' });
    await request(app)
      .get(authRoute)
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([{ userStatus: 503 }, { profileStatus: 503 }])(
    'fails closed when an upstream dependency is unavailable (%j)',
    async (options) => {
      const { app, log } = mockSupabase(options);
      const response = await request(app)
        .get(authRoute)
        .set('Authorization', `Bearer ${token}`)
        .expect(503);
      expect(response.body.error.code).toBe('AUTH_UNAVAILABLE');
      expect(response.text).not.toContain('Private upstream');
      expect(JSON.stringify(log.mock.calls)).not.toContain(token);
    },
  );

  it('keeps health available without Supabase while protected routes fail closed', async () => {
    const app = createApp({ corsOrigins: [], log: vi.fn() });
    await request(app).get('/api/v1/health').expect(200);
    await request(app)
      .get(adminRoute)
      .set('Authorization', `Bearer ${token}`)
      .expect(503);
  });
});

describe('Supabase environment configuration', () => {
  it('accepts a complete publishable configuration', () => {
    expect(
      readEnvironment({
        NODE_ENV: 'production',
        SUPABASE_URL: url,
        SUPABASE_PUBLISHABLE_KEY: publishableKey,
        SUPABASE_SECRET_KEY: 'sb_secret_fake',
      }).SUPABASE_URL,
    ).toBe(url);
  });

  it('requires both settings in production and rejects partial configuration in development', () => {
    expect(() => readEnvironment({ NODE_ENV: 'production' })).toThrow(
      /SUPABASE_URL/,
    );
    expect(() => readEnvironment({ SUPABASE_URL: url })).toThrow(
      /SUPABASE_PUBLISHABLE_KEY/,
    );
    expect(() =>
      readEnvironment({ SUPABASE_PUBLISHABLE_KEY: publishableKey }),
    ).toThrow(/SUPABASE_URL/);
  });

  it('rejects privileged keys and accepts a legacy local anon key', () => {
    const legacyKey = (role: string) =>
      `header.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.signature`;
    for (const key of ['sb_secret_fake', legacyKey('service_role')]) {
      expect(() =>
        readEnvironment({
          SUPABASE_URL: url,
          SUPABASE_PUBLISHABLE_KEY: key,
        }),
      ).toThrow(/SUPABASE_PUBLISHABLE_KEY/);
    }
    expect(
      readEnvironment({
        SUPABASE_URL: 'http://127.0.0.1:54321',
        SUPABASE_PUBLISHABLE_KEY: legacyKey('anon'),
      }).SUPABASE_PUBLISHABLE_KEY,
    ).toBe(legacyKey('anon'));
  });
});

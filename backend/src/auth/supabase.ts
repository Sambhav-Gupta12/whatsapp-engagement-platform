import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { HttpError } from '../shared/errors.ts';
import { staffRoles } from './staff.ts';
import type { StaffAuthenticator } from './staff.ts';

const staffProfile = z.object({
  user_id: z.uuid(),
  display_name: z.string().min(1),
  role: z.enum(staffRoles),
});

interface SupabaseOptions {
  url: string;
  publishableKey: string;
  fetch?: typeof fetch;
}

export function createSupabaseStaffAuthenticator({
  url,
  publishableKey,
  fetch: fetchOverride,
}: SupabaseOptions): StaffAuthenticator {
  const globalOptions = { fetch: fetchOverride };
  const verifier = createClient(url, publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: globalOptions,
  });

  return async (token) => {
    const { data: auth, error: authError } = await verifier.auth.getUser(token);
    if (authError) {
      if (
        [400, 401, 403].includes(authError.status ?? 0) ||
        authError.code === 'user_not_found'
      ) {
        throw new HttpError(
          401,
          'UNAUTHENTICATED',
          'A valid staff access token is required',
        );
      }
      throw new HttpError(
        503,
        'AUTH_UNAVAILABLE',
        'Staff authentication is temporarily unavailable',
      );
    }
    if (!auth.user) {
      throw new HttpError(
        401,
        'UNAUTHENTICATED',
        'A valid staff access token is required',
      );
    }
    if (auth.user.is_anonymous) {
      throw new HttpError(
        403,
        'FORBIDDEN',
        'An active staff profile is required',
      );
    }

    const caller = createClient(url, publishableKey, {
      accessToken: async () => token,
      db: { retry: false },
      global: globalOptions,
    });
    const { data, error } = await caller
      .from('staff_profiles')
      .select('user_id, display_name, role')
      .eq('user_id', auth.user.id)
      .eq('status', 'active')
      .maybeSingle();

    if (error) {
      throw new HttpError(
        503,
        'AUTH_UNAVAILABLE',
        'Staff authentication is temporarily unavailable',
      );
    }
    if (!data) {
      throw new HttpError(
        403,
        'FORBIDDEN',
        'An active staff profile is required',
      );
    }
    const profile = staffProfile.safeParse(data);
    if (!profile.success || profile.data.user_id !== auth.user.id) {
      throw new HttpError(
        503,
        'AUTH_UNAVAILABLE',
        'Staff authentication is temporarily unavailable',
      );
    }
    return {
      userId: profile.data.user_id,
      displayName: profile.data.display_name,
      role: profile.data.role,
    };
  };
}

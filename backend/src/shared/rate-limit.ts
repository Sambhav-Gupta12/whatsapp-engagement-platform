import type { RequestHandler } from 'express';
import type { StaffIdentity } from '../auth/staff.ts';
import { HttpError } from './errors.ts';

// Per-process authenticated actor limiter. Workers and public webhooks do not use it.
export function actorRateLimit(maxPerMinute: number): RequestHandler {
  const seen = new Map<string, { count: number; resetAt: number }>();
  return (_request, response, next) => {
    const actor = (response.locals.staff as StaffIdentity | undefined)?.userId;
    if (!actor)
      return next(
        new HttpError(401, 'UNAUTHORIZED', 'Staff authentication required'),
      );
    const now = Date.now();
    if (seen.size >= 10_000) {
      for (const [key, value] of seen)
        if (value.resetAt <= now) seen.delete(key);
      if (seen.size >= 10_000 && !seen.has(actor))
        return next(
          new HttpError(429, 'RATE_LIMITED', 'Request limit reached'),
        );
    }
    const state = seen.get(actor);
    if (!state || state.resetAt <= now) {
      seen.set(actor, { count: 1, resetAt: now + 60_000 });
      return next();
    }
    if (state.count >= maxPerMinute) {
      response.setHeader(
        'Retry-After',
        String(Math.max(1, Math.ceil((state.resetAt - now) / 1000))),
      );
      return next(new HttpError(429, 'RATE_LIMITED', 'Request limit reached'));
    }
    state.count++;
    next();
  };
}

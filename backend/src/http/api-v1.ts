import { Router } from 'express';
import { requireStaff } from '../auth/middleware.ts';
import { staffRoles } from '../auth/staff.ts';
import type { StaffAuthenticator, StaffIdentity } from '../auth/staff.ts';

export function createApiV1(authenticateStaff?: StaffAuthenticator) {
  const apiV1 = Router();

  apiV1.get('/health', (_request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.json({ status: 'ok' });
  });

  apiV1.get(
    '/auth/me',
    requireStaff(authenticateStaff, ...staffRoles),
    (_request, response) => {
      const staff = response.locals.staff as StaffIdentity;
      response.json({ staff });
    },
  );

  apiV1.get(
    '/admin/access',
    requireStaff(authenticateStaff, 'admin'),
    (_request, response) => {
      response.json({ access: 'admin' });
    },
  );

  return apiV1;
}

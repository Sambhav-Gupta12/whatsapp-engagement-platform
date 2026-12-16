import { Router } from 'express';
import { requireStaff } from '../auth/middleware.ts';
import { staffRoles } from '../auth/staff.ts';
import type { StaffAuthenticator, StaffIdentity } from '../auth/staff.ts';
import { createCustomerRoutes } from '../customers/routes.ts';
import type { CustomerRepository } from '../customers/repository.ts';

export function createApiV1(
  authenticateStaff?: StaffAuthenticator,
  customerRepository?: CustomerRepository,
  messagingMode:
    'mock_demo' | 'restricted_live_test' | 'production_live' = 'mock_demo',
) {
  const apiV1 = Router();

  apiV1.get('/health', (_request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.json({ status: 'ok' });
  });

  apiV1.get(
    '/config/messaging',
    requireStaff(authenticateStaff, ...staffRoles),
    (_request, response) => {
      response.setHeader('Cache-Control', 'no-store');
      response.json({ mode: messagingMode });
    },
  );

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

  apiV1.use(createCustomerRoutes(authenticateStaff, customerRepository));
  return apiV1;
}

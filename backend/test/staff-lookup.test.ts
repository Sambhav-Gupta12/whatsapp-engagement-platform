import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.ts';
import type { CrmRepository } from '../src/crm/repository.ts';

const authorization = { Authorization: 'Bearer a.b.c' };
const staff = vi.fn(async () => ({
  items: [
    {
      user_id: '00000000-0000-4000-8000-000000000001',
      display_name: 'Asha',
      role: 'agent',
    },
  ],
  total: 1,
  page: 1,
  pageSize: 25,
}));
function app(role: 'admin' | 'agent' = 'agent') {
  return createApp({
    corsOrigins: [],
    log: vi.fn(),
    authenticateStaff: async () => ({
      userId: '00000000-0000-4000-8000-000000000001',
      displayName: 'Asha',
      role,
    }),
    crmRepository: { staff } as unknown as CrmRepository,
  });
}
describe('staff directory', () => {
  it('requires authentication and bounds search input', async () => {
    expect((await request(app()).get('/api/v1/staff')).status).toBe(401);
    expect(
      (
        await request(app())
          .get('/api/v1/staff?pageSize=101')
          .set(authorization)
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app())
          .get(`/api/v1/staff?search=${'x'.repeat(101)}`)
          .set(authorization)
      ).status,
    ).toBe(400);
  });
  it('allows active agents and admins and returns the minimal directory contract', async () => {
    for (const role of ['agent', 'admin'] as const) {
      const response = await request(app(role))
        .get('/api/v1/staff?search=Ash')
        .set(authorization);
      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        items: [
          {
            user_id: '00000000-0000-4000-8000-000000000001',
            display_name: 'Asha',
            role: 'agent',
          },
        ],
        total: 1,
        page: 1,
        pageSize: 25,
      });
    }
    expect(staff).toHaveBeenCalledWith('Ash', 1, 25);
  });
});

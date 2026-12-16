import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import type { WhatsAppRepository } from '../src/whatsapp/repository.ts';
import { HttpError } from '../src/shared/errors.ts';

const actor = '10000000-0000-4000-8000-000000000081';
const valid = {
  expectedVersion: 2,
  timezone: 'Asia/Kolkata',
  contactDays: [1, 2, 3, 4, 5, 6, 7],
  contactStart: '09:00',
  contactEnd: '20:00',
  proactiveCooldownHours: 24,
  proactiveCustomerDailyCap: 3,
  proactiveDailyCap: 1000,
  operationalDailyCap: 1000,
};
function setup() {
  const repo = {
    policySettings: vi
      .fn()
      .mockResolvedValue({ version: 2, default_timezone: 'Asia/Kolkata' }),
    updatePolicySettings: vi.fn().mockResolvedValue({ version: 3 }),
  };
  const app = createApp({
    corsOrigins: [],
    log: vi.fn(),
    authenticateStaff: async (token) => ({
      userId: actor,
      displayName: 'Staff',
      role: token.startsWith('agent') ? 'agent' : 'admin',
    }),
    whatsapp: {
      repository: repo as unknown as WhatsAppRepository,
      mode: 'mock',
    },
  });
  return { app, repo };
}
const auth = (role = 'admin') => ({
  Authorization: `Bearer ${role}.header.signature`,
});
describe('administrator policy settings API', () => {
  it('protects persisted reads and returns repository values', async () => {
    const { app, repo } = setup();
    await request(app)
      .get('/api/v1/admin/communication-policy')
      .set(auth('agent'))
      .expect(403);
    const result = await request(app)
      .get('/api/v1/admin/communication-policy')
      .set(auth())
      .expect(200);
    expect(result.body.version).toBe(2);
    expect(repo.policySettings).toHaveBeenCalledTimes(1);
  });
  it('validates policy boundaries before persistence', async () => {
    const { app, repo } = setup();
    await request(app)
      .put('/api/v1/admin/communication-policy')
      .set(auth('agent'))
      .send(valid)
      .expect(403);
    for (const invalid of [
      { ...valid, contactDays: [] },
      { ...valid, contactEnd: '08:00' },
      { ...valid, timezone: '../bad' },
      { ...valid, proactiveDailyCap: 0 },
      { ...valid, unexpected: true },
    ])
      await request(app)
        .put('/api/v1/admin/communication-policy')
        .set(auth())
        .send(invalid)
        .expect(400);
    expect(repo.updatePolicySettings).not.toHaveBeenCalled();
  });
  it('passes the actor and version and reports conflicts', async () => {
    const { app, repo } = setup();
    await request(app)
      .put('/api/v1/admin/communication-policy')
      .set(auth())
      .send(valid)
      .expect(200);
    expect(repo.updatePolicySettings).toHaveBeenCalledWith(valid, actor);
    repo.updatePolicySettings.mockRejectedValueOnce(
      new HttpError(409, 'VERSION_CONFLICT', 'Policy settings changed'),
    );
    const conflict = await request(app)
      .put('/api/v1/admin/communication-policy')
      .set(auth())
      .send(valid)
      .expect(409);
    expect(conflict.body.error.code).toBe('VERSION_CONFLICT');
  });
});

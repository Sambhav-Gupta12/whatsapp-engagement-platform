import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import type { AnalyticsRepository } from '../src/analytics/repository.ts';
import { parseAnalyticsFilters } from '../src/analytics/filters.ts';

const id = '50000000-0000-4000-8000-000000000001';
function fixture() {
  const report = vi.fn().mockResolvedValue({
    filters: { scope: 'mock' },
    outreach: { acceptedMessages: 2 },
  });
  const app = createApp({
    corsOrigins: [],
    log: vi.fn(),
    analyticsRepository: { report } as unknown as AnalyticsRepository,
    authenticateStaff: async (token) => ({
      userId: id,
      displayName: 'Test',
      role: token.startsWith('agent') ? 'agent' : 'admin',
    }),
  });
  return { app, report };
}
const auth = (token = 'admin.header.signature') => ({
  Authorization: `Bearer ${token}`,
});

describe('analytics API', () => {
  it('requires an admin and preserves the response contract', async () => {
    const { app, report } = fixture();
    await request(app).get('/api/v1/analytics/overview').expect(401);
    await request(app)
      .get('/api/v1/analytics/overview')
      .set(auth('agent.header.signature'))
      .expect(403);
    const response = await request(app)
      .get('/api/v1/analytics/overview?scope=mock&timezone=Asia%2FKolkata')
      .set(auth())
      .expect(200);
    expect(response.body).toEqual({
      filters: { scope: 'mock' },
      outreach: { acceptedMessages: 2 },
    });
    expect(report).toHaveBeenCalledWith(
      'overview',
      expect.objectContaining({ scope: 'mock', timezone: 'Asia/Kolkata' }),
    );
  });

  it('rejects invalid filters before querying the repository', async () => {
    const { app, report } = fixture();
    for (const query of [
      'timezone=Invalid%2FZone',
      'grouping=month',
      'start=2026-01-01&end=2026-05-01',
      'start=2026-12-02&end=2026-12-01',
      'campaignId=bad',
      'scope=all',
    ]) {
      await request(app)
        .get(`/api/v1/analytics/trends?${query}`)
        .set(auth())
        .expect(400);
    }
    expect(report).not.toHaveBeenCalled();
  });

  it('validates campaign detail and applies bounded pagination', async () => {
    const { app, report } = fixture();
    await request(app)
      .get('/api/v1/analytics/campaigns/bad')
      .set(auth())
      .expect(400);
    await request(app)
      .get(`/api/v1/analytics/campaigns/${id}?page=2&pageSize=10`)
      .set(auth())
      .expect(200);
    expect(report).toHaveBeenCalledWith(
      'campaign-detail',
      expect.objectContaining({ page: 2, pageSize: 10 }),
      id,
    );
    await request(app)
      .get('/api/v1/analytics/campaigns?pageSize=101')
      .set(auth())
      .expect(400);
  });

  it('uses seven local calendar days by default and keeps date-only values', () => {
    expect(parseAnalyticsFilters({}, new Date('2026-12-16T04:00:00Z'))).toEqual(
      expect.objectContaining({
        start: '2026-12-10',
        end: '2026-12-17',
        timezone: 'Asia/Kolkata',
        scope: 'mock',
      }),
    );
    expect(
      parseAnalyticsFilters({ start: '2026-12-01', end: '2026-12-02' }).start,
    ).toBe('2026-12-01');
  });
});

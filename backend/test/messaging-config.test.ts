import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';

describe('messaging configuration contract', () => {
  for (const mode of [
    'mock_demo',
    'restricted_live_test',
    'production_live',
  ] as const) {
    it(`returns ${mode} to authenticated staff without sensitive configuration`, async () => {
      const app = createApp({
        corsOrigins: [],
        log: vi.fn(),
        messagingMode: mode,
        authenticateStaff: async () => ({
          userId: 'aa000000-0000-4000-8000-000000000001',
          displayName: 'Test Staff',
          role: 'agent',
        }),
      });
      const response = await request(app)
        .get('/api/v1/config/messaging')
        .set('Authorization', 'Bearer test.header.signature');
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ mode });
      expect(response.headers['cache-control']).toBe('no-store');
    });
  }

  it('requires staff authentication', async () => {
    const app = createApp({ corsOrigins: [], log: vi.fn() });
    const response = await request(app).get('/api/v1/config/messaging');
    expect(response.status).toBe(401);
  });
});

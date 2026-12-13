import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';

const allowedOrigin = 'http://localhost:5173';
const app = createApp({ corsOrigins: [allowedOrigin], log: vi.fn() });

describe('HTTP foundation', () => {
  it('reports liveness with security and request ID headers', async () => {
    const response = await request(app)
      .get('/api/v1/health')
      .expect(200)
      .expect('Content-Type', /json/)
      .expect('Cache-Control', 'no-store')
      .expect('X-Content-Type-Options', 'nosniff')
      .expect('X-Request-Id', /[a-f0-9-]{36}/);

    expect(response.body).toEqual({ status: 'ok' });
  });

  it('sends CORS headers for an allowed origin', async () => {
    await request(app)
      .get('/api/v1/health')
      .set('Origin', allowedOrigin)
      .expect(200)
      .expect('Access-Control-Allow-Origin', allowedOrigin);
  });

  it('omits CORS access for unlisted origins', async () => {
    const response = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://unlisted.example')
      .expect(200);

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('uses the JSON error envelope for unknown routes', async () => {
    const response = await request(app).get('/health').expect(404);

    expect(response.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
        requestId: response.headers['x-request-id'],
      },
    });
  });

  it('returns a sanitized error for malformed JSON', async () => {
    const response = await request(app)
      .post('/api/v1/health')
      .type('json')
      .send('{"invalid":')
      .expect(400);

    expect(response.body).toEqual({
      error: {
        code: 'INVALID_JSON',
        message: 'Request body must be valid JSON',
        requestId: response.headers['x-request-id'],
      },
    });
  });
});

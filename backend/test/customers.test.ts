import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import { parseCustomerCsv } from '../src/customers/import.ts';
import { normalizePhone } from '../src/customers/validation.ts';
import type { CustomerRepository } from '../src/customers/repository.ts';
import { HttpError } from '../src/shared/errors.ts';

const id = '10000000-0000-4000-8000-000000000001';
const token = 'test.header.signature';
const customer = {
  id,
  phone_e164: '+12025550123',
  display_name: 'Fictional Mira',
  preferred_language: 'en',
  status: 'active',
  is_test: true,
  preferences: {},
  interests: [],
  tags: [],
  segment_ids: [],
  consent_status: 'unknown',
};
const repository = {
  list: vi.fn().mockResolvedValue({ items: [customer], total: 1 }),
  get: vi.fn().mockResolvedValue(customer),
  save: vi.fn().mockResolvedValue(id),
  recordConsent: vi.fn().mockResolvedValue(7),
  activity: vi
    .fn()
    .mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 25 }),
  consent: vi.fn().mockResolvedValue([]),
  getContactPreferences: vi.fn().mockResolvedValue({
    timezone: null,
    days: null,
    start: null,
    end: null,
    effectiveTimezone: 'Asia/Kolkata',
    effectiveDays: [1, 2, 3, 4, 5, 6, 7],
    effectiveStart: '09:00',
    effectiveEnd: '20:00',
  }),
  saveContactPreferences: vi
    .fn()
    .mockResolvedValue({ timezone: 'Asia/Kolkata' }),
  marketingRestrictions: vi.fn().mockResolvedValue([]),
  resolveMarketingRestriction: vi.fn().mockResolvedValue({
    id: '20000000-0000-4000-8000-000000000001',
    status: 'resolved',
  }),
  listSegments: vi.fn().mockResolvedValue([]),
  listTags: vi.fn().mockResolvedValue([]),
  createSegment: vi.fn().mockResolvedValue({ id, name: 'Prospects' }),
  updateSegment: vi.fn().mockResolvedValue({ id, name: 'Prospects' }),
  setSegments: vi.fn().mockResolvedValue(undefined),
  archive: vi.fn().mockResolvedValue(undefined),
};
function app(role: 'admin' | 'agent') {
  return createApp({
    corsOrigins: [],
    log: vi.fn(),
    authenticateStaff: async () => ({
      userId: id,
      displayName: 'Test Staff',
      role,
    }),
    customerRepository: repository as unknown as CustomerRepository,
  });
}
function authorized(builder: request.Test) {
  return builder.set('Authorization', `Bearer ${token}`);
}
const input = {
  phone: '(202) 555-0123',
  defaultCountry: 'US',
  displayName: 'Fictional Mira',
  preferredLanguage: 'en',
  isTest: true,
  preferences: {},
  interests: [],
  tags: [],
};

describe('customer APIs', () => {
  it('requires authentication and permits read access for agents', async () => {
    await request(app('agent')).get('/api/v1/customers').expect(401);
    await authorized(
      request(app('agent')).get(
        '/api/v1/customers?page=1&pageSize=25&consent=unknown',
      ),
    ).expect(200, { items: [customer], total: 1, page: 1, pageSize: 25 });
    expect(repository.list).toHaveBeenCalledWith(
      expect.objectContaining({ consent: 'unknown' }),
    );
  });

  it('normalizes phones and creates customers without a consent event', async () => {
    repository.save.mockClear();
    repository.recordConsent.mockClear();
    await authorized(
      request(app('admin')).post('/api/v1/customers').send(input),
    ).expect(201);
    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        phoneE164: '+12025550123',
        activity: 'created',
      }),
    );
    expect(repository.recordConsent).not.toHaveBeenCalled();
  });

  it('requires admin role for writes and consent grants', async () => {
    await authorized(
      request(app('agent')).post('/api/v1/customers').send(input),
    ).expect(403);
    await authorized(
      request(app('agent')).post(`/api/v1/customers/${id}/consent`).send({
        decision: 'granted',
        source: 'web_form',
        evidenceReference: 'receipt-123',
        occurredAt: '2026-12-13T00:00:00Z',
      }),
    ).expect(403);
  });

  it('allows agents to record opt-outs with evidence', async () => {
    repository.recordConsent.mockClear();
    await authorized(
      request(app('agent')).post(`/api/v1/customers/${id}/consent`).send({
        decision: 'revoked',
        source: 'customer_request',
        evidenceReference: 'conversation-123',
        occurredAt: '2026-12-13T00:00:00Z',
      }),
    ).expect(201, { eventId: 7 });
    expect(repository.recordConsent).toHaveBeenCalledWith(
      id,
      expect.objectContaining({ decision: 'revoked' }),
      id,
    );
  });

  it('exposes marketing holds to staff but permits only admins to resolve them', async () => {
    const restrictionId = '20000000-0000-4000-8000-000000000001';
    await authorized(
      request(app('agent')).get(
        `/api/v1/customers/${id}/marketing-restrictions`,
      ),
    ).expect(200, { restrictions: [] });
    await authorized(
      request(app('agent'))
        .post(
          `/api/v1/customers/${id}/marketing-restrictions/${restrictionId}/resolve`,
        )
        .send({ reason: 'Customer confirmed preference' }),
    ).expect(403);
    repository.resolveMarketingRestriction.mockClear();
    await authorized(
      request(app('admin'))
        .post(
          `/api/v1/customers/${id}/marketing-restrictions/${restrictionId}/resolve`,
        )
        .send({ reason: 'Customer confirmed preference' }),
    ).expect(200);
    expect(repository.resolveMarketingRestriction).toHaveBeenCalledWith(
      id,
      restrictionId,
      id,
      'Customer confirmed preference',
    );
  });

  it('reads and validates audited contact preferences with admin-only updates', async () => {
    await authorized(
      request(app('agent')).get(`/api/v1/customers/${id}/contact-preferences`),
    ).expect(200);
    const valid = {
      timezone: 'Asia/Kolkata',
      days: [1, 2, 3, 4, 5],
      start: '09:00',
      end: '18:00',
    };
    await authorized(
      request(app('agent'))
        .put(`/api/v1/customers/${id}/contact-preferences`)
        .send(valid),
    ).expect(403);
    await authorized(
      request(app('admin'))
        .put(`/api/v1/customers/${id}/contact-preferences`)
        .send(valid),
    ).expect(200);
    expect(repository.saveContactPreferences).toHaveBeenCalledWith(
      id,
      valid,
      id,
    );
    await authorized(
      request(app('admin'))
        .put(`/api/v1/customers/${id}/contact-preferences`)
        .send({ ...valid, timezone: 'Mars/Olympus' }),
    ).expect(400);
    await authorized(
      request(app('admin'))
        .put(`/api/v1/customers/${id}/contact-preferences`)
        .send({ ...valid, start: '20:00', end: '09:00' }),
    ).expect(400);
    await authorized(
      request(app('admin'))
        .put(`/api/v1/customers/${id}/contact-preferences`)
        .send({ ...valid, days: [1, 1] }),
    ).expect(400);
  });

  it('validates phone, page size, and customer id', async () => {
    await authorized(
      request(app('admin'))
        .post('/api/v1/customers')
        .send({ ...input, phone: 'bad' }),
    ).expect(400);
    await authorized(
      request(app('agent')).get('/api/v1/customers?pageSize=1000'),
    ).expect(400);
    await authorized(
      request(app('agent')).get('/api/v1/customers/not-a-uuid'),
    ).expect(400);
  });

  it('imports CSV rows without recording consent and reports database duplicates', async () => {
    repository.save
      .mockReset()
      .mockResolvedValueOnce(id)
      .mockRejectedValueOnce(
        new HttpError(409, 'DUPLICATE', 'Duplicate customer'),
      );
    repository.recordConsent.mockClear();
    await authorized(
      request(app('admin'))
        .post('/api/v1/customers/import?defaultCountry=US&isTest=true')
        .set('Content-Type', 'text/csv')
        .send(
          'phone,display_name\n2025550123,Fictional Mira\n2025550124,Fictional Jay\n',
        ),
    ).expect(200, { created: 1, duplicates: [3] });
    expect(repository.recordConsent).not.toHaveBeenCalled();
  });

  it('prevalidates CSV before saving and rejects duplicate normalized phones', async () => {
    repository.save.mockClear();
    await authorized(
      request(app('admin'))
        .post('/api/v1/customers/import?defaultCountry=US')
        .set('Content-Type', 'text/csv')
        .send(
          'phone,display_name\n2025550123,Fictional Mira\n+12025550123,Fictional Jay\n',
        ),
    ).expect(400);
    expect(repository.save).not.toHaveBeenCalled();
  });
});

describe('phone and CSV parsing', () => {
  it('validates a complete phone rather than extracting one from surrounding text', () => {
    expect(normalizePhone('202 555 0123', 'US')).toBe('+12025550123');
    expect(() => normalizePhone('call me at 202 555 0123', 'US')).toThrow();
  });

  it('parses quoted CSV names and leaves consent absent', () => {
    expect(
      parseCustomerCsv(
        'phone,display_name\n+12025550123,"Mira, Fictional"\n',
      )[0],
    ).toMatchObject({
      displayName: 'Mira, Fictional',
      phoneE164: '+12025550123',
    });
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
  UpstreamError,
  ValidationError,
  type AppError,
} from '../../src/errors';
import { checkResponse } from '../../src/plugins/contract';
import { buildTestApp, type TestApp } from '../helpers/app';

// Test-only routes outside the contract: the contract plugin still requires their error bodies to be Problems.
const THROWERS: Record<string, () => AppError | Error> = {
  'bad-request': () => new BadRequestError('q is too short'),
  unauthorized: () => new UnauthorizedError(),
  'not-found': () => new NotFoundError('Roof request not found'),
  conflict: () => new ConflictError('Measurement in progress', 'MEASUREMENT_IN_PROGRESS'),
  'too-many': () => new TooManyRequestsError(42),
  upstream: () => new UpstreamError('Geocoder timed out', 'UPSTREAM_TIMEOUT'),
  validation: () => new ValidationError([{ field: 'contact.email', message: 'must match format "email"' }]),
  crash: () => new Error('database password is s3cret'),
};

function routes(app: FastifyInstance) {
  for (const [name, make] of Object.entries(THROWERS)) {
    app.get(`/__test/${name}`, async () => {
      throw make();
    });
  }
  app.post('/__test/echo', async (req) => req.body);
}

const problemSchemaErrors = (body: unknown) => checkResponse(null, 400, body);

describe('problem+json error handling (BE-1.2)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp({}, routes);
  });
  afterAll(() => t.app.close());

  it.each([
    ['bad-request', 400, 'BAD_REQUEST'],
    ['unauthorized', 401, 'UNAUTHORIZED'],
    ['not-found', 404, 'NOT_FOUND'],
    ['conflict', 409, 'MEASUREMENT_IN_PROGRESS'],
    ['too-many', 429, 'RATE_LIMITED'],
    ['upstream', 502, 'UPSTREAM_TIMEOUT'],
    ['validation', 422, 'VALIDATION_FAILED'],
  ] as const)('%s → %i %s, a contract Problem', async (name, status, code) => {
    const res = await t.app.inject({ method: 'GET', url: `/__test/${name}?token=abc` });
    expect(res.statusCode).toBe(status);
    expect(res.headers['content-type']).toBe('application/problem+json; charset=utf-8');
    const body = res.json();
    expect(problemSchemaErrors(body)).toEqual([]);
    expect(body).toEqual(
      expect.objectContaining({ type: 'about:blank', status, code, instance: `/__test/${name}` }),
    );
  });

  it('ValidationError carries field errors (contract ValidationProblem)', async () => {
    const body = (await t.app.inject({ method: 'GET', url: '/__test/validation' })).json();
    expect(body.errors).toEqual([{ field: 'contact.email', message: 'must match format "email"' }]);
  });

  it('429 sets Retry-After', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/__test/too-many' });
    expect(res.headers['retry-after']).toBe('42');
  });

  it('an unexpected error is a 500 that reveals nothing, but is logged', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/__test/crash' });
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('s3cret');
    expect(res.json()).toEqual(
      expect.objectContaining({ status: 500, code: 'INTERNAL_ERROR', title: 'Internal Server Error' }),
    );
    expect(t.logs.some((l) => l.level === 50 && JSON.stringify(l).includes('s3cret'))).toBe(true);
  });

  it('unknown routes are 404 problems', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/v1/nothing-here' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual(expect.objectContaining({ code: 'ROUTE_NOT_FOUND', status: 404 }));
  });

  it("Fastify's own client errors become problems too (malformed JSON, wrong media type)", async () => {
    const bad = await t.app.inject({
      method: 'POST',
      url: '/__test/echo',
      headers: { 'content-type': 'application/json' },
      payload: '{"oops":',
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.headers['content-type']).toContain('application/problem+json');
    expect(problemSchemaErrors(bad.json())).toEqual([]);
    const media = await t.app.inject({
      method: 'POST',
      url: '/__test/echo',
      headers: { 'content-type': 'text/csv' },
      payload: 'a,b',
    });
    expect(media.statusCode).toBe(415);
    expect(problemSchemaErrors(media.json())).toEqual([]);
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { operations } from '../../src/plugins/contract';
import { buildTestApp, type TestApp } from '../helpers/app';
import { expectMatchesContract } from '../helpers/contract';

let t: TestApp | undefined;
afterEach(async () => {
  await t?.app.close();
  t = undefined;
});

// these tests register their own handler for a contract operation, so the real routes stay out
const BARE = { featureRoutes: false };

const suggestion = { id: 'ADS-1', label: 'Võru tn 70, Tartu', lat: 58.370206, lng: 26.721988 };

describe('operations from the contract (BE-1.3)', () => {
  it('knows every operationId in openapi.yaml with Fastify paths', () => {
    expect(operations.size).toBe(21); // + getBuildingRoof, previewBuildingLayout (CC-5), listRoofRefinements, startRoofRefinement (CC-6), uploadRoofPhotos, listRoofPhotos, getRoofPhotoContent (CC-7)
    expect(operations.get('getRoofRequest')).toEqual(
      expect.objectContaining({
        method: 'GET',
        url: '/v1/admin/roof-requests/:requestId',
        validationStatus: 404,
      }),
    );
    // documents neither 400, 422 nor 404 → 400 fallback (contract gap, see CC-3)
    expect(operations.get('listRoofRequests')!.validationStatus).toBe(400);
    expect(operations.get('createRoofRequest')!.validationStatus).toBe(422);
    expect(operations.get('getRoofRequestPublic')!.validationStatus).toBe(404);
    expect(operations.get('startRoofRefinement')).toMatchObject({
      method: 'POST',
      url: '/v1/admin/roof-requests/:requestId/refinements',
    });
  });

  it('refuses an operationId that is not in the contract', async () => {
    await expect(
      buildTestApp({}, (app) => app.operation('deleteEverything', async () => ({})), BARE),
    ).rejects.toThrow(/Unknown operationId/);
  });
});

describe('response validation', () => {
  const bad = (app: FastifyInstance) =>
    app.operation('searchAddresses', async () => ({ items: [{ id: 1 }] }));

  it('strict (tests): a response that does not match the contract fails the request', async () => {
    t = await buildTestApp({}, bad, BARE);
    const res = await t.app.inject({ method: 'GET', url: '/v1/addresses/search?q=Võru' });
    expect(res.statusCode).toBe(500);
    expect(() => expectMatchesContract(res, 'searchAddresses', 200)).toThrow(/expected status 200, got 500/);
    expect(JSON.stringify(t.logs)).toContain('does not match the contract');
  });

  it('warn (production): the response goes out, the violation is logged', async () => {
    t = await buildTestApp({ NODE_ENV: 'production' }, bad, BARE);
    const res = await t.app.inject({ method: 'GET', url: '/v1/addresses/search?q=Võru' });
    expect(res.statusCode).toBe(200);
    expect(t.logs.some((l) => l.msg === 'contract violation in response' && l.level === 40)).toBe(true);
  });

  it('an undocumented status is a violation', async () => {
    t = await buildTestApp(
      {},
      (app) => app.operation('listProducts', async (_req, reply) => reply.status(201).send({ items: [] })),
      BARE,
    );
    expect((await t.app.inject({ method: 'GET', url: '/v1/products' })).statusCode).toBe(500);
  });

  it('expectMatchesContract passes for a valid response', async () => {
    t = await buildTestApp(
      {},
      (app) => app.operation('searchAddresses', async () => ({ items: [suggestion] })),
      BARE,
    );
    const res = await t.app.inject({ method: 'GET', url: '/v1/addresses/search?q=Võru' });
    expectMatchesContract(res, 'searchAddresses', 200);
  });
});

describe('request validation', () => {
  it('query parameters are validated and coerced (400 with field errors where only 400 is documented)', async () => {
    let seen: unknown;
    t = await buildTestApp(
      {},
      (app) =>
        app.operation('searchAddresses', async (req) => {
          seen = req.query;
          return { items: [] };
        }),
      BARE,
    );
    const missing = await t.app.inject({ method: 'GET', url: '/v1/addresses/search' });
    expectMatchesContract(missing, 'searchAddresses', 400);
    expect(missing.json().errors).toEqual([expect.objectContaining({ field: 'query.q' })]);

    const ok = await t.app.inject({ method: 'GET', url: '/v1/addresses/search?q=Tamme&limit=3' });
    expectMatchesContract(ok, 'searchAddresses', 200);
    expect(seen).toEqual({ q: 'Tamme', limit: 3 }); // limit coerced to a number
  });

  it('request bodies are validated: 422 ValidationProblem with JSON paths', async () => {
    t = await buildTestApp({}, (app) => app.operation('createRoofRequest', async () => ({})), BARE);
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/roof-requests',
      payload: { contact: { email: 'not-an-email' } },
    });
    expectMatchesContract(res, 'createRoofRequest', 422);
    const fields = (res.json().errors as { field: string }[]).map((e) => e.field);
    expect(fields).toContain('contact.email');
  });

  it('invalid path or token where the contract documents only 404 → 404', async () => {
    t = await buildTestApp({}, (app) => app.operation('getRoofRequestPublic', async () => ({})), BARE);
    const res = await t.app.inject({ method: 'GET', url: '/v1/roof-requests/not-a-uuid' });
    expectMatchesContract(res, 'getRoofRequestPublic', 404);
  });
});

// MSW mocks: cover every operationId, every response matches the contract, state machine works.
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  handlers,
  handlersByOperation,
  MEASURING_MS,
  mockControl,
  MOCK_LOGIN,
  QUEUED_MS,
} from '../src/mocks';
import { expectResponse, operationIds } from './contract';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => mockControl.reset());
afterAll(() => server.close());

const BASE = 'http://mock.test';
async function call(op: string, path: string, init: RequestInit & { scenario?: string } = {}) {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  if (init.scenario) headers.set('x-mock-scenario', init.scenario);
  const res = await fetch(BASE + path, { ...init, headers });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  expectResponse(op, res.status, body);
  return { status: res.status, body, headers: res.headers };
}

const address = {
  id: 'ads-3759881',
  label: 'Pilliroo tn 11, Tammiste küla, Tori vald, Pärnu maakond',
  lat: 58.36545,
  lng: 24.57221,
};
const newRequest = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    address,
    buildingId: 'ehr-121388566',
    contact: { name: 'Test Klient', email: 'test@example.ee', phone: null },
    notes: null,
    consent: { accepted: true, textVersion: 'privacy-2026-11' },
    ...over,
  });

describe('MSW mocks', () => {
  it('cover every operationId in the contract', () => {
    expect(Object.keys(handlersByOperation).sort()).toEqual([...operationIds].sort());
  });

  it('public flow: search → buildings → create → queued → measuring → measured', async () => {
    expect((await call('getHealth', '/health')).body.status).toBe('ok');
    const search = await call('searchAddresses', '/v1/addresses/search?q=pilliroo%2011');
    expect(search.body.items[0].id).toBe('ads-3759881');
    expect((await call('searchAddresses', '/v1/addresses/search?q=ab')).status).toBe(400);

    const b = await call('findBuildings', `/v1/buildings?lat=${address.lat}&lng=${address.lng}`);
    expect(b.body.items[0]).toMatchObject({ id: 'ehr-121388566', containsAddressPoint: true });

    const created = await call('createRoofRequest', '/v1/roof-requests', {
      method: 'POST',
      body: newRequest(),
    });
    expect(created.status).toBe(202);
    const { id, publicToken } = created.body;
    const pub = () => call('getRoofRequestPublic', `/v1/roof-requests/${id}?token=${publicToken}`);
    expect((await pub()).body).toMatchObject({ measurementStatus: 'queued', summary: null });
    mockControl.advance(QUEUED_MS + 10);
    expect((await pub()).body.measurementStatus).toBe('measuring');
    mockControl.advance(MEASURING_MS);
    const done = (await pub()).body;
    expect(done.measurementStatus).toBe('measured');
    expect(done.summary.panelCount).toBeGreaterThan(0);
    expect(
      (await call('getRoofRequestPublic', `/v1/roof-requests/${id}?token=wrong-token-0000000000`)).status,
    ).toBe(404);
  });

  it('validation, honeypot, skipped building and scenarios', async () => {
    const bad = await call('createRoofRequest', '/v1/roof-requests', {
      method: 'POST',
      body: newRequest({ contact: { name: 'A', email: 'nope' } }),
    });
    expect(bad.status).toBe(422);
    expect(bad.body.errors.map((e: { field: string }) => e.field)).toEqual(['contact.name', 'contact.email']);

    const skipped = await call('createRoofRequest', '/v1/roof-requests', {
      method: 'POST',
      body: newRequest({ buildingId: null }),
    });
    expect(skipped.body.measurementStatus).toBe('needs_manual_review');

    const manual = await call('createRoofRequest', '/v1/roof-requests', {
      method: 'POST',
      body: newRequest(),
      scenario: 'needs_manual',
    });
    mockControl.advance(MEASURING_MS + 10);
    const m = await call(
      'getRoofRequestPublic',
      `/v1/roof-requests/${manual.body.id}?token=${manual.body.publicToken}`,
    );
    expect(m.body.measurementStatus).toBe('needs_manual_review');

    const limited = await call('createRoofRequest', '/v1/roof-requests', {
      method: 'POST',
      body: newRequest(),
      scenario: 'errors',
    });
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('60');
    expect(
      (await call('searchAddresses', '/v1/addresses/search?q=tamme', { scenario: 'errors' })).status,
    ).toBe(502);
    expect(
      (await call('searchAddresses', '/v1/addresses/search?q=tamme', { scenario: 'empty' })).body.items,
    ).toEqual([]);
  });

  it('admin flow: login → list → detail → patch → layout → remeasure', async () => {
    expect((await call('getMe', '/v1/auth/me')).status).toBe(401);
    expect((await call('listRoofRequests', '/v1/admin/roof-requests')).status).toBe(401);
    const wrong = await call('login', '/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ ...MOCK_LOGIN, password: 'wrongpass1' }),
    });
    expect(wrong.status).toBe(401);
    expect(
      (await call('login', '/v1/auth/login', { method: 'POST', body: JSON.stringify(MOCK_LOGIN) })).status,
    ).toBe(200);
    expect((await call('getMe', '/v1/auth/me')).body.email).toBe(MOCK_LOGIN.email);

    const list = await call('listRoofRequests', '/v1/admin/roof-requests?pageSize=5');
    expect(list.body).toMatchObject({ page: 1, pageSize: 5, total: 10 });
    const measured = await call(
      'listRoofRequests',
      '/v1/admin/roof-requests?measurementStatus=measured&q=pilliroo',
    );
    expect(measured.body.items).toHaveLength(1);
    const id = measured.body.items[0].id;

    const detail = await call('getRoofRequest', `/v1/admin/roof-requests/${id}`);
    expect(detail.body.measurement.facets.length).toBe(4);
    expect(
      (await call('getRoofRequest', '/v1/admin/roof-requests/00000000-0000-4000-8000-000000000000')).status,
    ).toBe(404);

    const patched = await call('updateRoofRequest', `/v1/admin/roof-requests/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ salesStatus: 'quoted', internalNotes: 'Pakkumine saadetud' }),
    });
    expect(patched.body.salesStatus).toBe('quoted');
    expect(
      (await call('updateRoofRequest', `/v1/admin/roof-requests/${id}`, { method: 'PATCH', body: '{}' }))
        .status,
    ).toBe(422);

    const products = await call('listProducts', '/v1/products');
    const layout = await call('recomputeLayout', `/v1/admin/roof-requests/${id}/layout`, {
      method: 'POST',
      body: JSON.stringify({
        productId: products.body.items[1].id,
        setbacks: { eaveM: 0.5, ridgeM: 0.5, rakeM: 0.5, hipValleyM: 0.5, obstacleM: 0.5 },
      }),
    });
    expect(layout.body.productId).toBe(products.body.items[1].id);
    expect(layout.body.totals.panelCount).toBeGreaterThan(0);

    const re = await call('remeasureRoofRequest', `/v1/admin/roof-requests/${id}/remeasure`, {
      method: 'POST',
    });
    expect(re.body.measurementStatus).toBe('queued');
    expect(
      (await call('remeasureRoofRequest', `/v1/admin/roof-requests/${id}/remeasure`, { method: 'POST' }))
        .status,
    ).toBe(409);
    expect(
      (
        await call('recomputeLayout', `/v1/admin/roof-requests/${id}/layout`, {
          method: 'POST',
          body: JSON.stringify({ productId: 'x' }),
        })
      ).status,
    ).toBe(409);
    mockControl.advance(MEASURING_MS + 10);
    expect((await call('getRoofRequest', `/v1/admin/roof-requests/${id}`)).body.measurementStatus).toBe(
      'measured',
    );

    expect((await call('logout', '/v1/auth/logout', { method: 'POST' })).status).toBe(204);
    expect((await call('getMe', '/v1/auth/me')).status).toBe(401);
  });

  it('measurement corrections (CC-4): preview, save, versions, 409, 422', async () => {
    type F = { id: string; orientation: string; areaSlopedM2: number };
    await call('login', '/v1/auth/login', { method: 'POST', body: JSON.stringify(MOCK_LOGIN) });
    const pilliroo = await call('listRoofRequests', '/v1/admin/roof-requests?q=pilliroo');
    const id = pilliroo.body.items[0].id;
    const url = `/v1/admin/roof-requests/${id}/measurement/corrections`;
    const post = (body: unknown, scenario?: string) =>
      call('correctMeasurement', url, { method: 'POST', body: JSON.stringify(body), scenario });

    const detail = async () => (await call('getRoofRequest', `/v1/admin/roof-requests/${id}`)).body;
    const base = (await detail()).measurement;
    const nw = (base.facets as F[]).find((f) => f.orientation === 'NW')!;
    const fill = { baseMeasurementId: base.id, ops: [{ type: 'fillNotches', facetId: nw.id }] };

    // preview: the exact roof-geometry answer, nothing saved
    const preview = await post({ ...fill, dryRun: true });
    expect(preview.status).toBe(200);
    expect(preview.body.measurement.totals.areaSlopedM2).toBeCloseTo(245.2, 1);
    expect((preview.body.measurement.facets as F[]).find((f) => f.id === nw.id)!.areaSlopedM2).toBeCloseTo(
      107.8,
      1,
    );
    expect(preview.body.measurement.correction).toMatchObject({ baseMeasurementId: base.id, ops: fill.ops });
    expect((await detail()).measurement.id).toBe(base.id);

    // invalid input → 422 pointing at the operation
    const unknown = await post({ baseMeasurementId: base.id, ops: [{ type: 'fillNotches', facetId: 'X9' }] });
    expect(unknown.status).toBe(422);
    expect(unknown.body.errors[0].field).toBe('ops[0].facetId');
    expect((await post({ baseMeasurementId: base.id, ops: [] })).status).toBe(422);
    expect((await post(fill, 'errors')).body.code).toBe('GEOMETRY_INVALID');

    // save → new current version with its own layout
    const saved = await post({ ...fill, note: 'Katus jätkub sisselõike kohal' });
    const after = await detail();
    expect(after.measurement.id).toBe(saved.body.measurement.id);
    expect(after.measurement.totals.areaSlopedM2).toBeCloseTo(245.2, 1);
    expect(after.layout.id).toBe(saved.body.layout.id);

    // the old base is no longer current → 409
    const stale = await post(fill);
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe('MEASUREMENT_CHANGED');

    // approximate engine: overhang grows the roof, removeFacet drops one
    const over = await post({
      baseMeasurementId: after.measurement.id,
      ops: [{ type: 'overhang', eaveM: 0.5, rakeM: 0.3 }],
      dryRun: true,
    });
    expect(over.body.measurement.totals.areaSlopedM2).toBeGreaterThan(
      after.measurement.totals.areaSlopedM2 + 15,
    );
    const flat = (after.measurement.facets as F[]).find((f) => f.orientation === 'FLAT')!;
    const fewer = await post({
      baseMeasurementId: after.measurement.id,
      ops: [{ type: 'removeFacet', facetId: flat.id }],
      dryRun: true,
    });
    expect(fewer.body.measurement.totals.facetCount).toBe(3);

    const versions = await call('listMeasurements', `/v1/admin/roof-requests/${id}/measurements`);
    expect(versions.body.items.map((v: { isCurrent: boolean }) => v.isCurrent)).toEqual([true, false]);
    expect(versions.body.items[0].correction.note).toBe('Katus jätkub sisselõike kohal');
    expect(versions.body.items[1].correction).toBeNull();

    await call('logout', '/v1/auth/logout', { method: 'POST' });
    expect((await post(fill)).status).toBe(401);
  });
});

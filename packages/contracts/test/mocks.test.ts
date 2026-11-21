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
  REFINING_MS,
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

  it('AI refinements (CC-6): seeded review, start → queued → running → completed, conflicts', async () => {
    const list = (id: string) => call('listRoofRefinements', `/v1/admin/roof-requests/${id}/refinements`);
    const start = (id: string) =>
      call('startRoofRefinement', `/v1/admin/roof-requests/${id}/refinements`, { method: 'POST' });
    const id = '435acb8b-8214-424d-a053-dd3ddaf5fb43'; // fixtures/requests/measured-pilliroo-11.json
    const queuedId = '3f30e55c-9687-414a-8618-4349822445d7'; // fixtures/requests/queued.json

    expect((await list(id)).status).toBe(401);
    await call('login', '/v1/auth/login', { method: 'POST', body: JSON.stringify(MOCK_LOGIN) });
    const seeded = (await list(id)).body.items;
    expect(seeded).toHaveLength(1);
    expect(seeded[0]).toMatchObject({ status: 'completed', obstacles: [] });
    expect(seeded[0].facetFindings.map((f: { facetId: string }) => f.facetId)).toEqual(['F3', 'F2', 'F4']);
    expect(seeded[0].layoutImpact.panelCountBefore).toBe(74);

    const started = await start(id);
    expect(started.status).toBe(202);
    expect(started.body.status).toBe('queued');
    expect((await start(id)).status).toBe(409);
    mockControl.advance(1500);
    expect((await list(id)).body.items[0].status).toBe('running');
    mockControl.advance(REFINING_MS);
    const done = (await list(id)).body.items;
    expect(done).toHaveLength(2);
    expect(done[0]).toMatchObject({ id: started.body.id, status: 'completed' });
    expect(done[0].summary).toBeTruthy();

    expect((await start(queuedId)).status).toBe(409);
    expect((await list('00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });
});

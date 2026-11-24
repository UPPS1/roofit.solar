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
import * as mockStore from '../src/mocks/store';
import { expectResponse, operationIds } from './contract';

const server = setupServer(...handlers);
// MOCK_LOGIN carries no password; Vitest provides it (vitest.config.ts)
const STAFF = { ...MOCK_LOGIN, password: process.env.MOCK_STAFF_PASSWORD ?? '' };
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
    // no password is built into the mocks (the hosted web app ships them)
    expect(MOCK_LOGIN.password).toBe('');
    expect(
      (await call('login', '/v1/auth/login', { method: 'POST', body: JSON.stringify(MOCK_LOGIN) })).status,
    ).toBe(401);
    expect(
      (await call('login', '/v1/auth/login', { method: 'POST', body: JSON.stringify(STAFF) })).status,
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
    await call('login', '/v1/auth/login', { method: 'POST', body: JSON.stringify(STAFF) });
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

  it('oblique aerial photos (CC-11): list by wall, house crop, admin clicks move the roof outline', async () => {
    const id = '435acb8b-8214-424d-a053-dd3ddaf5fb43'; // Pilliroo tn 11
    await call('logout', '/v1/auth/logout', { method: 'POST' }); // MSW keeps the previous test's cookie
    expect((await call('listObliquePhotos', `/v1/admin/roof-requests/${id}/oblique-photos`)).status).toBe(
      401,
    );
    await call('login', '/v1/auth/login', { method: 'POST', body: JSON.stringify(STAFF) });

    const list = (await call('listObliquePhotos', `/v1/admin/roof-requests/${id}/oblique-photos`)).body;
    expect(list.attribution).toBe('Maa- ja Ruumiamet');
    expect(list.walls.map((w: { id: string }) => w.id)).toEqual(['SE-1', 'SW-4']);
    const photo = list.items.find((p: { crop: unknown }) => p.crop !== null);
    expect(photo.credit).toBe('Kaldaerofoto 2024-05-03, Maa- ja Ruumiamet');
    expect(photo.pose.source).toBe('corners');
    // a photo without a crop has no outline to correct
    const plain = list.items.find((p: { crop: unknown }) => p.crop === null);
    expect(plain.outline).toBeNull();

    const crop = await fetch(`${BASE}/v1/admin/roof-requests/${id}/oblique-photos/${photo.id}/crop`);
    expect(crop.status).toBe(200);
    expect(crop.headers.get('content-type')).toBe('image/jpeg');
    expect((await fetch(`${BASE}/v1/admin/roof-requests/${id}/oblique-photos/${plain.id}/crop`)).status).toBe(
      404,
    );

    // the outline is 18 px right and 12 px up of the house: four clicks put it back
    const pose = (body: unknown, photoId = photo.id) =>
      call('correctObliquePose', `/v1/admin/roof-requests/${id}/oblique-photos/${photoId}/pose`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
    const truth: Record<string, [number, number]> = {
      v1: [90, 260],
      v2: [550, 260],
      v3: [322, 120],
      v4: [560, 250],
    };
    const points = Object.entries(truth).map(([pointId, [x, y]]) => ({ pointId, x, y }));
    const fixed = await pose({ points });
    expect(fixed.status).toBe(200);
    expect(fixed.body.pose).toEqual({ source: 'admin', focalPx: 18900, rmsPx: 0 });
    expect(fixed.body.outline.points[0]).toEqual({ id: 'v1', x: 90, y: 260 });
    const again = (await call('listObliquePhotos', `/v1/admin/roof-requests/${id}/oblique-photos`)).body;
    expect(again.items.find((p: { id: string }) => p.id === photo.id).pose.source).toBe('admin');

    const bad = await pose({ points: [...points.slice(0, 3), { pointId: 'nope', x: 1, y: 2 }] });
    expect(bad.status).toBe(422);
    expect(bad.body.errors.map((e: { field: string }) => e.field)).toEqual(['points[3].pointId']);
    expect((await pose({ points: points.slice(0, 3) })).status).toBe(422);
    expect((await pose({ points }, plain.id)).status).toBe(409);

    // search again: measured → 202; a request still being measured → 409
    expect(
      (await call('refreshObliquePhotos', `/v1/admin/roof-requests/${id}/oblique-photos`, { method: 'POST' }))
        .status,
    ).toBe(202);
    const other = (await call('listRoofRequests', '/v1/admin/roof-requests?status=queued')).body.items[0];
    if (other) {
      const r = await call('refreshObliquePhotos', `/v1/admin/roof-requests/${other.id}/oblique-photos`, {
        method: 'POST',
      });
      expect(r.status).toBe(409);
      // nothing found yet: empty lists
      const empty = (await call('listObliquePhotos', `/v1/admin/roof-requests/${other.id}/oblique-photos`))
        .body;
      expect([empty.fetchedAt, empty.items, empty.walls]).toEqual([null, [], []]);
    }
  });

  it('facade reading (CC-12): nothing before it is read, then the reading; photos or oblique crops needed', async () => {
    const id = '435acb8b-8214-424d-a053-dd3ddaf5fb43'; // Pilliroo tn 11: a customer photo and an oblique crop
    const token = mockStore.current(id)!.token;
    const pub = `/v1/roof-requests/${id}/facade?token=${token}`;
    const none = await call('getFacadePublic', pub);
    expect([none.status, none.body.code]).toEqual([404, 'NO_FACADE']);
    expect(
      (await call('getFacadePublic', `/v1/roof-requests/${id}/facade?token=wrong-token-0000000000`)).status,
    ).toBe(404);

    const read = await call('readFacadePublic', pub, { method: 'POST' });
    expect(read.status).toBe(200);
    expect(read.body.walls.map((w: { id: string }) => w.id)).toEqual(['SE-1', 'SW-4']);
    expect(read.body.walls[0].sources).toEqual(['oblique']);
    expect((await call('getFacadePublic', pub)).body).toEqual(read.body);

    await call('logout', '/v1/auth/logout', { method: 'POST' });
    expect((await call('getFacade', `/v1/admin/roof-requests/${id}/facade`)).status).toBe(401);
    await call('login', '/v1/auth/login', { method: 'POST', body: JSON.stringify(STAFF) });
    expect((await call('getFacade', `/v1/admin/roof-requests/${id}/facade`)).body.summary).toBe(
      read.body.summary,
    );
    expect(
      (await call('readFacade', `/v1/admin/roof-requests/${id}/facade`, { method: 'POST' })).status,
    ).toBe(200);

    // a measured request without photos or crops; a request still in the queue
    const flat = (await call('listRoofRequests', '/v1/admin/roof-requests?pageSize=50')).body.items.find(
      (r: { measurementStatus: string; id: string }) => r.measurementStatus === 'measured' && r.id !== id,
    );
    const noPhotos = await call('readFacade', `/v1/admin/roof-requests/${flat.id}/facade`, {
      method: 'POST',
    });
    expect([noPhotos.status, noPhotos.body.code]).toEqual([409, 'NO_PHOTOS']);
    const queued = await call(
      'readFacade',
      '/v1/admin/roof-requests/3f30e55c-9687-414a-8618-4349822445d7/facade',
      {
        method: 'POST',
      },
    );
    expect([queued.status, queued.body.code]).toEqual([409, 'NOT_MEASURED']);
  });

  it('customer photos (CC-7): upload with consent, limits, admin list and content, agent sees them', async () => {
    const id = '435acb8b-8214-424d-a053-dd3ddaf5fb43'; // measured Pilliroo, one seeded photo
    const token = (await import('../fixtures/request-tokens.json')).default[id as never] as string;
    const jpeg = (n = 1) => new File([new Uint8Array(n).fill(0xff)], 'katus.jpg', { type: 'image/jpeg' });
    const upload = async (files: File[], opts: { consent?: string; token?: string } = {}) => {
      const form = new FormData();
      if (opts.consent !== '') form.append('consent', opts.consent ?? 'true');
      for (const f of files) form.append('photos', f);
      const res = await fetch(`${BASE}/v1/roof-requests/${id}/photos?token=${opts.token ?? token}`, {
        method: 'POST',
        body: form,
      });
      const body = await res.json();
      expectResponse('uploadRoofPhotos', res.status, body);
      return { status: res.status, body };
    };

    const created = await upload([jpeg(), jpeg(2)]);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ photoCount: 3, maxPhotos: 10 });
    expect(created.body.items).toHaveLength(2);
    const pub = await call('getRoofRequestPublic', `/v1/roof-requests/${id}?token=${token}`);
    expect(pub.body.photoCount).toBe(3);

    expect((await upload([jpeg()], { consent: '' })).status).toBe(422);
    expect((await upload([], {})).status).toBe(422);
    expect((await upload([jpeg()], { token: 'wrong-token-0000000000' })).status).toBe(404);
    expect((await upload([new File(['x'], 'a.gif', { type: 'image/gif' })])).status).toBe(415);
    expect((await upload(Array.from({ length: 8 }, () => jpeg()))).status).toBe(409);

    const list = () => call('listRoofPhotos', `/v1/admin/roof-requests/${id}/photos`);
    await call('logout', '/v1/auth/logout', { method: 'POST' }); // MSW keeps the previous test's cookie
    expect((await list()).status).toBe(401);
    await call('login', '/v1/auth/login', { method: 'POST', body: JSON.stringify(STAFF) });
    const photos = (await list()).body.items;
    expect(photos).toHaveLength(3);
    const content = await fetch(`${BASE}/v1/admin/roof-requests/${id}/photos/${photos[0].id}`);
    expect(content.status).toBe(200);
    expect(content.headers.get('content-type')).toBe('image/jpeg');
    expect((await content.arrayBuffer()).byteLength).toBe(photos[0].sizeBytes);
    const missing = await fetch(
      `${BASE}/v1/admin/roof-requests/${id}/photos/00000000-0000-4000-8000-000000000000`,
    );
    expect(missing.status).toBe(404);

    const started = await call('startRoofRefinement', `/v1/admin/roof-requests/${id}/refinements`, {
      method: 'POST',
    });
    // newest first, at most four
    expect(started.body.photoIds).toEqual([photos[2].id, photos[1].id, photos[0].id]);
  });

  it('photo capture info (CC-10): stored per photo, null allowed, bad entries are 422', async () => {
    const id = '435acb8b-8214-424d-a053-dd3ddaf5fb43';
    const token = (await import('../fixtures/request-tokens.json')).default[id as never] as string;
    const jpeg = () => new File([new Uint8Array(4).fill(0xff)], 'sein.jpg', { type: 'image/jpeg' });
    const upload = async (count: number, captures: unknown) => {
      const form = new FormData();
      form.append('consent', 'true');
      for (let i = 0; i < count; i++) form.append('photos', jpeg());
      form.append('captures', new Blob([JSON.stringify(captures)], { type: 'application/json' }));
      const res = await fetch(`${BASE}/v1/roof-requests/${id}/photos?token=${token}`, {
        method: 'POST',
        body: form,
      });
      const body = await res.json();
      expectResponse('uploadRoofPhotos', res.status, body);
      return { status: res.status, body };
    };
    const wall = {
      type: 'LineString',
      coordinates: [
        [24.5721, 58.3654],
        [24.5724, 58.3655],
      ],
    };
    const front = {
      kind: 'wall',
      spotId: 'W1',
      walls: [wall],
      facingDeg: 152,
      sideSource: 'device',
      camera: { position: [24.5723, 58.3652], accuracyM: 6, headingDeg: 332, pitchDeg: 4 },
      qualityWarnings: ['dark'],
    };
    expect((await upload(2, [front, null])).status).toBe(201);

    await call('login', '/v1/auth/login', { method: 'POST', body: JSON.stringify(STAFF) });
    const items = (await call('listRoofPhotos', `/v1/admin/roof-requests/${id}/photos`)).body.items;
    // FE-11.3: the seeded photo shows the south-facing wall of the footprint, the phone 10 m in front
    const seed = items[0].capture;
    expect(seed).toMatchObject({ kind: 'wall', spotId: 'W1', sideSource: 'device' });
    expect(Math.abs(seed.facingDeg - 180)).toBeLessThan(45);
    expect(seed.camera.headingDeg).toBe((seed.facingDeg + 180) % 360);
    const footprint = (await call('getRoofRequest', `/v1/admin/roof-requests/${id}`)).body.measurement
      .building.footprint.coordinates[0] as number[][];
    const corners = footprint.map((p) => p.map((v) => Math.round(v * 1e7) / 1e7).join());
    for (const p of seed.walls[0].coordinates as number[][]) expect(corners).toContain(p.join());
    expect(items.at(-2).capture).toEqual(front);
    expect(items.at(-1).capture).toBeUndefined();

    const bad = await upload(1, [{ kind: 'wall', facingDeg: 360 }]);
    expect(bad.status).toBe(422);
    expect(bad.body.errors[0].field).toBe('captures[0].facingDeg');
    expect((await upload(1, [{ kind: 'window' }])).body.errors[0].field).toBe('captures[0].kind');
    expect((await upload(1, [front, front])).body.errors[0].field).toBe('captures');

    // building step (CC-9): validated the same way, capture kept by photo id
    const form = new FormData();
    form.append('consent', 'true');
    form.append('photos', jpeg());
    form.append('captures', new Blob([JSON.stringify([front])], { type: 'application/json' }));
    const res = await fetch(`${BASE}/v1/buildings/ehr-121388566/photos`, { method: 'POST', body: form });
    const body = await res.json();
    expectResponse('uploadBuildingPhotos', res.status, body);
    expect(res.status).toBe(201);
    expect(mockStore.buildingCapture(body.items[0].id)).toEqual(front);
  });
});

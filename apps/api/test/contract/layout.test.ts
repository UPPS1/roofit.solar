// BE-6.3: GET /v1/products and POST /v1/admin/roof-requests/{id}/layout against the seeded database.
import type { LayoutParams, PanelLayout } from '@roofit/contracts';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { DbConnection } from '../../src/db';
import { buildTestApp, type TestApp } from '../helpers/app';
import { createTestStaff, loginCookie } from '../helpers/auth';
import { expectMatchesContract } from '../helpers/contract';
import { createTestDb } from '../helpers/db';

const STAFF = 'layout@auth.test';
// seeded requests (packages/contracts/fixtures/requests)
const MEASURED = {
  gable: 'a30fb243-634f-4075-a89c-a51d45769ce1',
  chimney: '6fb56ccf-1ddf-4139-a379-a9d9569ad451',
  flat: '91635295-7e20-4dc7-b37d-4a45ffd7c0a2',
  lShape: 'a1045ff0-f04c-419a-92ce-604b49756ce6',
  hip: '45f0f17f-c3b3-4859-9169-b6b16267de77',
  pilliroo: '435acb8b-8214-424d-a053-dd3ddaf5fb43',
};
const QUEUED = '3f30e55c-9687-414a-8618-4349822445d7';
const MEASURING = '9ca74650-66ab-4672-9dbd-40af8bb6a430';
const FAILED = '6435065c-7fe3-4b2a-8bbb-f94d8d8a834b';
const MANUAL = 'ba73ac2a-7fc6-4788-a3d9-4b1fb6addbc6';

let db: DbConnection;
let staffId: string;
beforeAll(async () => {
  db = createTestDb();
  staffId = (await createTestStaff(db, STAFF)).id;
});
afterAll(async () => {
  await db.user.delete({ where: { id: staffId } });
  await db.$disconnect();
});

let t: TestApp | undefined;
afterEach(async () => {
  await t?.app.close();
  t = undefined;
  // the endpoint commits: drop the recomputed layouts and make the seeded ones current again
  const seeded = await db.panelLayout.findMany({
    where: { requestId: { in: Object.values(MEASURED) } },
    orderBy: { createdAt: 'asc' },
    distinct: ['requestId'],
    select: { id: true, requestId: true },
  });
  for (const { id, requestId } of seeded) {
    await db.panelLayout.deleteMany({ where: { requestId, id: { not: id } } });
    await db.panelLayout.update({ where: { id }, data: { isCurrent: true } });
  }
});

// simple production: deterministic and no network (PVGIS has its own tests, BE-6.2)
const app = async () => (t = await buildTestApp({ PRODUCTION_ESTIMATOR: 'simple' }));
const params = (over: Partial<LayoutParams> = {}): LayoutParams => ({
  productId: 'roofit-nuclick-180',
  setbacks: { eaveM: 0.3, ridgeM: 0.3, rakeM: 0.3, hipValleyM: 0.3, obstacleM: 0.3 },
  mounting: 'along_slope',
  includeFacetIds: null,
  minFacetAreaM2: 4,
  ...over,
});
const recompute = async (requestId: string, body: unknown, cookie?: string) =>
  t!.app.inject({
    method: 'POST',
    url: `/v1/admin/roof-requests/${requestId}/layout`,
    payload: body as object,
    headers: cookie ? { cookie } : {},
  });

describe('GET /v1/products (listProducts)', () => {
  it('200 with the active products from the database', async () => {
    await app();
    const res = await t!.app.inject({ method: 'GET', url: '/v1/products' });
    expectMatchesContract(res, 'listProducts', 200);
    expect((res.json() as { items: { id: string }[] }).items.map((p) => p.id)).toEqual([
      'roofit-nuclick-180',
      'roofit-nuclick-210',
    ]);
  });

  it('hides an inactive product', async () => {
    await app();
    await db.product.update({ where: { id: 'roofit-nuclick-210' }, data: { active: false } });
    try {
      const res = await t!.app.inject({ method: 'GET', url: '/v1/products' });
      expect((res.json() as { items: { id: string }[] }).items.map((p) => p.id)).toEqual([
        'roofit-nuclick-180',
      ]);
    } finally {
      await db.product.update({ where: { id: 'roofit-nuclick-210' }, data: { active: true } });
    }
  });
});

describe('POST /v1/admin/roof-requests/{requestId}/layout (recomputeLayout)', () => {
  it('200: the new layout is current and the previous one is kept with isCurrent = false', async () => {
    await app();
    const cookie = await loginCookie(t!.app, STAFF);
    const before = await db.panelLayout.findFirstOrThrow({
      where: { requestId: MEASURED.gable, isCurrent: true },
    });

    const res = await recompute(
      MEASURED.gable,
      params({ productId: 'roofit-nuclick-210', mounting: 'across_slope' }),
      cookie,
    );
    expectMatchesContract(res, 'recomputeLayout', 200);
    const layout = res.json() as PanelLayout;
    expect(layout.productId).toBe('roofit-nuclick-210');
    expect(layout.params.mounting).toBe('across_slope');
    expect(layout.totals.panelCount).toBe(layout.panels.length);
    expect(layout.totals.panelCount).toBeGreaterThan(0);
    expect(layout.production.method).toBe('simple');

    const rows = await db.panelLayout.findMany({ where: { requestId: MEASURED.gable } });
    expect(rows.filter((r) => r.isCurrent).map((r) => r.id)).toEqual([layout.id]);
    expect(rows.find((r) => r.id === before.id)?.isCurrent).toBe(false);
  });

  it.each(Object.entries(MEASURED))(
    '%s: the stored parameters give back the stored layout (the roof model is rebuilt faithfully)',
    async (_name, requestId) => {
      await app();
      const cookie = await loginCookie(t!.app, STAFF);
      const stored = await db.panelLayout.findFirstOrThrow({ where: { requestId, isCurrent: true } });
      const res = await recompute(requestId, stored.params, cookie);
      expectMatchesContract(res, 'recomputeLayout', 200);
      const layout = res.json() as PanelLayout;
      const storedTotals = stored.totals as PanelLayout['totals'];
      const storedPerFacet = stored.perFacet as PanelLayout['perFacet'];
      expect(layout.totals.panelCount).toBe(storedTotals.panelCount);
      expect(layout.totals.kwp).toBeCloseTo(storedTotals.kwp, 6);
      expect(layout.totals.annualKwh).toBeCloseTo(storedTotals.annualKwh, 0);
      expect(layout.perFacet.map((f) => [f.facetId, f.panelCount, f.excludedReason ?? null])).toEqual(
        storedPerFacet.map((f) => [f.facetId, f.panelCount, f.excludedReason ?? null]),
      );
    },
  );

  it('includeFacetIds limits the layout to those facets', async () => {
    await app();
    const cookie = await loginCookie(t!.app, STAFF);
    const res = await recompute(MEASURED.hip, params({ includeFacetIds: ['F1'] }), cookie);
    expectMatchesContract(res, 'recomputeLayout', 200);
    const layout = res.json() as PanelLayout;
    expect(new Set(layout.panels.map((p) => p.facetId))).toEqual(
      new Set(layout.totals.panelCount ? ['F1'] : []),
    );
  });

  it('401 without a session', async () => {
    await app();
    expectMatchesContract(await recompute(MEASURED.gable, params()), 'recomputeLayout', 401);
  });

  it('404 for an unknown request', async () => {
    await app();
    const cookie = await loginCookie(t!.app, STAFF);
    const res = await recompute('00000000-0000-4000-8000-000000000000', params(), cookie);
    expectMatchesContract(res, 'recomputeLayout', 404);
  });

  it.each([
    ['queued', QUEUED, 'MEASUREMENT_RUNNING'],
    ['measuring', MEASURING, 'MEASUREMENT_RUNNING'],
    ['failed (no measurement)', FAILED, 'NO_MEASUREMENT'],
    ['needs_manual_review without a measurement', MANUAL, 'NO_MEASUREMENT'],
  ])('409 when the request is %s', async (_why, requestId, code) => {
    await app();
    const cookie = await loginCookie(t!.app, STAFF);
    const res = await recompute(requestId, params(), cookie);
    expectMatchesContract(res, 'recomputeLayout', 409);
    expect(res.json()).toMatchObject({ code });
  });

  it.each([
    ['a setback over 3 m', params({ setbacks: { ...params().setbacks, eaveM: 5 } })],
    ['no setbacks', { productId: 'roofit-nuclick-180' }],
    ['an unknown mounting', { ...params(), mounting: 'diagonal' }],
    ['an unknown product', params({ productId: 'tesla-solar-roof' })],
    ['an unknown facet', params({ includeFacetIds: ['F1', 'F99'] })],
  ])('422 for %s', async (_why, body) => {
    await app();
    const cookie = await loginCookie(t!.app, STAFF);
    const res = await recompute(MEASURED.gable, body, cookie);
    expectMatchesContract(res, 'recomputeLayout', 422);
  });

  it('422 for an inactive product', async () => {
    await app();
    const cookie = await loginCookie(t!.app, STAFF);
    await db.product.update({ where: { id: 'roofit-nuclick-210' }, data: { active: false } });
    try {
      const res = await recompute(MEASURED.gable, params({ productId: 'roofit-nuclick-210' }), cookie);
      expectMatchesContract(res, 'recomputeLayout', 422);
    } finally {
      await db.product.update({ where: { id: 'roofit-nuclick-210' }, data: { active: true } });
    }
  });
});

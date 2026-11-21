// CC-5: roof preview on the building step (GET /v1/buildings/{id}/roof, POST /v1/buildings/{id}/layout).
// Fixture roof data (BUILDINGS=fixture) and the simple production estimate: deterministic, no network.
import type { BuildingRoof, LayoutParams, PanelLayout } from '@roofit/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestApp } from '../helpers/app';
import { expectMatchesContract } from '../helpers/contract';
import { createTestDb } from '../helpers/db';

const GABLE = 'fixture-bld-gable-10x8-30';
const PILLIROO = 'ehr-121388566';
const SHED = 'fixture-bld-gable-10x8-30-shed'; // a candidate without roof data

let t: TestApp | undefined;
afterEach(async () => {
  await t?.app.close();
  t = undefined;
});
const app = async () => (t = await buildTestApp({ BUILDINGS: 'fixture', PRODUCTION_ESTIMATOR: 'simple' }));
const params = (over: Partial<LayoutParams> = {}): LayoutParams => ({
  productId: 'roofit-nuclick-180',
  setbacks: { eaveM: 0.3, ridgeM: 0.3, rakeM: 0.3, hipValleyM: 0.3, obstacleM: 0.3 },
  mounting: 'along_slope',
  includeFacetIds: null,
  minFacetAreaM2: 4,
  ...over,
});
const getRoof = (id: string) => t!.app.inject({ method: 'GET', url: `/v1/buildings/${id}/roof` });
const previewLayout = (id: string, body: unknown) =>
  t!.app.inject({ method: 'POST', url: `/v1/buildings/${id}/layout`, payload: body as object });

describe('GET /v1/buildings/{buildingId}/roof (getBuildingRoof)', () => {
  it('200: measurement with vertex heights and the default layout, nothing stored', async () => {
    await app();
    const db = createTestDb();
    try {
      const before = await db.roofMeasurement.count();
      const res = await getRoof(GABLE);
      expectMatchesContract(res, 'getBuildingRoof', 200);
      const roof = res.json() as BuildingRoof;
      expect(roof.buildingId).toBe(GABLE);
      expect(roof.measurement.facets.length).toBeGreaterThan(0);
      expect(roof.measurement.facets.every((f) => Array.isArray(f.vertexHeightsM))).toBe(true);
      expect(roof.layout?.totals.panelCount).toBeGreaterThan(0);
      expect(await db.roofMeasurement.count()).toBe(before);
    } finally {
      await db.$disconnect();
    }
  });

  it('404 NO_ROOF_DATA for a building without roof data', async () => {
    await app();
    const res = await getRoof(SHED);
    expectMatchesContract(res, 'getBuildingRoof', 404);
    expect(res.json()).toMatchObject({ code: 'NO_ROOF_DATA' });
  });
});

describe('POST /v1/buildings/{buildingId}/layout (previewBuildingLayout)', () => {
  it('200: the same parameters give the same panels as the default layout', async () => {
    await app();
    const roof = (await getRoof(PILLIROO)).json() as BuildingRoof;
    const res = await previewLayout(PILLIROO, params());
    expectMatchesContract(res, 'previewBuildingLayout', 200);
    expect((res.json() as PanelLayout).totals.panelCount).toBe(roof.layout!.totals.panelCount);
  });

  it('another product changes the layout', async () => {
    await app();
    const a = (await previewLayout(PILLIROO, params())).json() as PanelLayout;
    const b = (
      await previewLayout(PILLIROO, params({ productId: 'roofit-nuclick-210' }))
    ).json() as PanelLayout;
    expect(b.productId).toBe('roofit-nuclick-210');
    expect(b.totals.panelCount).not.toBe(a.totals.panelCount);
  });

  it('422 for an unknown product or facet, 404 without roof data', async () => {
    await app();
    const product = await previewLayout(PILLIROO, params({ productId: 'no-such-product' }));
    expectMatchesContract(product, 'previewBuildingLayout', 422);
    const facet = await previewLayout(PILLIROO, params({ includeFacetIds: ['F99'] }));
    expectMatchesContract(facet, 'previewBuildingLayout', 422);
    const none = await previewLayout(SHED, params());
    expectMatchesContract(none, 'previewBuildingLayout', 404);
  });
});

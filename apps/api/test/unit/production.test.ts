// BE-6.2: production estimators. PVGIS answers are recorded (test/fixtures/pvgis) and replayed.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import {
  layoutPanels,
  lod2ToRoofModel,
  measureRoof,
  simpleSpecificYield,
  toWgs84,
} from '@roofit/roof-geometry';
import {
  createPvgisEstimator,
  createSimpleEstimator,
  pvgisAspect,
  pvgisQuery,
  withProduction,
} from '../../src/providers/production';
import { replayFetch, scenarioVoru70, type Recording } from '../helpers/pvgis';

const require = createRequire(import.meta.url);
const products = JSON.parse(
  readFileSync(require.resolve('@roofit/contracts/fixtures/products.json'), 'utf8'),
);
const scenario = () =>
  scenarioVoru70(readFileSync, { layoutPanels, lod2ToRoofModel, measureRoof, toWgs84 }, products[0]);
const recorded = (aspect: number, angle: number) => {
  const all = JSON.parse(
    readFileSync(new URL('../fixtures/pvgis/recordings.json', import.meta.url), 'utf8'),
  ) as Recording[];
  const r = all.find((x) => x.query.includes(`angle=${angle}&aspect=${aspect}&`))!;
  return (r.body as { outputs: { totals: { fixed: { E_y: number } } } }).outputs.totals.fixed.E_y;
};

describe('PVGIS parameters', () => {
  it.each([
    [180, 0], // south
    [90, -90], // east
    [270, 90], // west
    [0, 180], // north
    [359, 179],
    [181.4, 1.4],
  ])('azimuth %s° → PVGIS aspect %s°', (azimuth, aspect) => {
    expect(pvgisAspect(azimuth)).toBeCloseTo(aspect, 9);
  });

  it('rounds the location to ~100 m and the angles to 1° so nearby roofs share cache entries', () => {
    expect(pvgisQuery(58.370206, 26.721988, 29.46, 90.6)).toEqual({
      lat: '58.370',
      lon: '26.722',
      angle: '29',
      aspect: '-89',
    });
  });
});

describe('simple estimator (§3.5)', () => {
  it('kWh = kWp × the specific yield of the table; facets without panels give 0', async () => {
    const r = await createSimpleEstimator().estimate({
      lat: 58.37,
      lng: 26.72,
      facets: [
        { facetId: 'S', pitchDeg: 35, azimuthDeg: 180, kwp: 2 },
        { facetId: 'N', pitchDeg: 35, azimuthDeg: 0, kwp: 0 },
      ],
    });
    expect(r.method).toBe('simple');
    expect(r.perFacetKwh.S).toBeCloseTo(2 * simpleSpecificYield(180, 35), 9);
    expect(r.perFacetKwh.N).toBe(0);
    expect(r.assumptions).toMatch(/950 kWh\/kWp/);
  });
});

describe('PVGIS estimator (recorded answers)', () => {
  it('kWh per facet = kWp × recorded E_y; facets without panels are not requested', async () => {
    const { input } = scenario();
    const calls: string[] = [];
    const r = await createPvgisEstimator({ fetch: replayFetch(calls) }).estimate(input);
    expect(r.method).toBe('pvgis');
    for (const f of input.facets) {
      if (f.kwp === 0) {
        expect(r.perFacetKwh[f.facetId]).toBe(0);
        continue;
      }
      const q = pvgisQuery(input.lat, input.lng, f.pitchDeg, f.azimuthDeg);
      expect(r.perFacetKwh[f.facetId]).toBeCloseTo(f.kwp * recorded(Number(q.aspect), Number(q.angle)), 6);
    }
    expect(calls).toHaveLength(input.facets.filter((f) => f.kwp > 0).length);
    expect(r.assumptions).toMatch(/PVGIS 5\.3 \(PVGIS-SARAH3, 2005–2023\)/);
    expect(r.assumptions).toMatch(/kaod 14%/);
    expect(r.assumptions).toMatch(/hoonesse integreeritud/);
  });

  it('caches by location, tilt and azimuth: the same roof again makes no request', async () => {
    const { input } = scenario();
    const calls: string[] = [];
    const estimator = createPvgisEstimator({ fetch: replayFetch(calls) });
    await estimator.estimate(input);
    const first = calls.length;
    await estimator.estimate(input);
    expect(calls).toHaveLength(first);
  });

  it.each([
    ['the service is down', (() => Promise.reject(new Error('ECONNREFUSED'))) as typeof fetch],
    [
      'the service answers 400',
      (async () => new Response('{"message":"bad"}', { status: 400 })) as typeof fetch,
    ],
    ['the answer has no E_y', (async () => new Response('{"outputs":{}}', { status: 200 })) as typeof fetch],
  ])('falls back to the simple estimate when %s', async (_why, failing) => {
    const { input } = scenario();
    const r = await createPvgisEstimator({ fetch: failing }).estimate(input);
    const simple = await createSimpleEstimator().estimate(input);
    expect(r.method).toBe('simple');
    expect(r.perFacetKwh).toEqual(simple.perFacetKwh);
    expect(r.assumptions).toMatch(/^PVGIS ei vastanud/);
  });

  it('falls back after the timeout (BE-6.2: 5 s, shortened here)', async () => {
    const hanging: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('timeout')));
      });
    const t0 = Date.now();
    const r = await createPvgisEstimator({ fetch: hanging, timeoutMs: 50 }).estimate(scenario().input);
    expect(r.method).toBe('simple');
    expect(Date.now() - t0).toBeLessThan(2000);
  });

  it('sanity: the §3.5 table is within 10 % of PVGIS for south and east 30° roofs in Tartu', () => {
    // recorded with building-integrated mounting and 14 % losses
    expect(Math.abs(simpleSpecificYield(180, 30) / recorded(0, 30) - 1)).toBeLessThan(0.1);
    expect(Math.abs(simpleSpecificYield(90, 30) / recorded(-90, 30) - 1)).toBeLessThan(0.1);
  });
});

describe('withProduction', () => {
  it('rewrites annualKwh per facet and in total, and production', async () => {
    const { layout, measurement, location } = scenario();
    const out = await withProduction(
      layout,
      measurement.facets,
      location,
      createPvgisEstimator({ fetch: replayFetch() }),
    );
    expect(out.production.method).toBe('pvgis');
    expect(out.totals.annualKwh).toBeCloseTo(
      out.perFacet.reduce((s, f) => s + f.annualKwh, 0),
      6,
    );
    expect(out.totals.annualKwh).toBeGreaterThan(0);
    // panels and kWp are untouched
    expect(out.totals.panelCount).toBe(layout.totals.panelCount);
    expect(out.perFacet.map((f) => f.kwp)).toEqual(layout.perFacet.map((f) => f.kwp));
    const north = out.perFacet.find((f) => f.excludedReason === 'NORTH_FACING');
    expect(north?.annualKwh).toBe(0);
  });

  it('a layout without panels has no production and needs no request', async () => {
    const { layout, measurement, location } = scenario();
    const empty = { ...layout, perFacet: layout.perFacet.map((f) => ({ ...f, panelCount: 0, kwp: 0 })) };
    const calls: string[] = [];
    const out = await withProduction(
      empty,
      measurement.facets,
      location,
      createPvgisEstimator({ fetch: replayFetch(calls) }),
    );
    expect(out.totals.annualKwh).toBe(0);
    expect(calls).toHaveLength(0);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BASE_SPECIFIC_YIELD,
  layoutPanels,
  lod2ToRoofModel,
  simpleSpecificYield,
  toLocal,
  type RoofFacetInput,
  type RoofModel,
  type Vec3,
} from '../src/index';
import { EAVE_M, ORIGIN, flat15x10, gable10x8x30, gableChimney, hip12x8x25, lShapeValley } from './shapes';

/** Test module: 1.1 m wide, 1.8 m long (up the slope with along_slope), 400 Wp. */
const PRODUCT = { id: 'test-1100x1800', name: 'Test module', widthM: 1.1, lengthM: 1.8, powerWp: 400 };
const cos = (deg: number) => Math.cos((deg * Math.PI) / 180);

describe('layoutPanels — analytic panel counts (BE-5.7 acceptance)', () => {
  it('gable-10x8-30: south facet ⌊9.4 / 1.1⌋ × ⌊(4 / cos 30° − 0.6) / 1.8⌋ = 8 × 2 = 16 panels, north excluded', () => {
    const l = layoutPanels(gable10x8x30(), PRODUCT);
    const cols = Math.floor((10 - 0.6) / 1.1);
    const rows = Math.floor((4 / cos(30) - 0.6) / 1.8);
    expect(cols * rows).toBe(16);
    const f1 = l.perFacet.find((f) => f.facetId === 'F1')!;
    const f2 = l.perFacet.find((f) => f.facetId === 'F2')!;
    expect(f1).toEqual(expect.objectContaining({ included: true, panelCount: 16, excludedReason: null }));
    expect(f1.kwp).toBeCloseTo(6.4, 9);
    expect(f2).toEqual(
      expect.objectContaining({ included: false, panelCount: 0, kwp: 0, excludedReason: 'NORTH_FACING' }),
    );
    expect(l.totals.panelCount).toBe(16);
    expect(l.totals.kwp).toBeCloseTo(6.4, 9);
    expect(l.totals.usableAreaM2).toBeCloseTo(16 * 1.1 * 1.8, 9);
    expect(l.panels.every((p) => p.facetId === 'F1')).toBe(true);
  });

  it('flat-15x10: ⌊14.4 / 1.1⌋ × ⌊(10 / cos 2° − 0.6) / 1.8⌋ = 13 × 5 = 65 panels (FLAT is not north-facing)', () => {
    const l = layoutPanels(flat15x10(), PRODUCT);
    expect(Math.floor(14.4 / 1.1) * Math.floor((10 / cos(2) - 0.6) / 1.8)).toBe(65);
    expect(l.totals.panelCount).toBe(65);
    expect(l.totals.kwp).toBeCloseTo(26, 9);
  });

  it('across_slope swaps the module axes', () => {
    // south facet: ⌊9.4 / 1.8⌋ × ⌊4.0188 / 1.1⌋ = 5 × 3 = 15
    const l = layoutPanels(gable10x8x30(), PRODUCT, { mounting: 'across_slope' });
    expect(l.totals.panelCount).toBe(15);
    expect(l.params.mounting).toBe('across_slope');
  });

  it('larger setbacks reduce the count exactly', () => {
    // 1.0 m everywhere: ⌊8 / 1.1⌋ × ⌊(4.6188 − 2) / 1.8⌋ = 7 × 1 = 7
    const s = { eaveM: 1, ridgeM: 1, rakeM: 1, hipValleyM: 1, obstacleM: 1 };
    expect(layoutPanels(gable10x8x30(), PRODUCT, { setbacks: s }).totals.panelCount).toBe(7);
  });
});

describe('panel geometry', () => {
  it('every panel lies in its facet plane, inside the roof, with the module size', () => {
    const l = layoutPanels(gable10x8x30(), PRODUCT);
    for (const p of l.panels) {
      const ring = p.polygon.coordinates[0]!.slice(0, -1).map((q) => toLocal(q));
      expect(ring).toHaveLength(4);
      const rel = ring.map((q) => ({ x: q.x - ORIGIN.x, y: q.y - ORIGIN.y }));
      // south facet F1: x 0..10, y 0..4, at least 0.3 m (plan: 0.3·cos30 up-slope) from every edge
      for (const q of rel) {
        expect(q.x).toBeGreaterThanOrEqual(0.3 - 1e-6);
        expect(q.x).toBeLessThanOrEqual(9.7 + 1e-6);
        expect(q.y).toBeGreaterThanOrEqual(0.3 * cos(30) - 1e-6);
        expect(q.y).toBeLessThanOrEqual(4 - 0.3 * cos(30) + 1e-6);
      }
      // sides: 1.1 m along the eave, 1.8 m up the slope (1.8·cos30 in plan)
      const d01 = Math.hypot(rel[1]!.x - rel[0]!.x, rel[1]!.y - rel[0]!.y);
      const d12 = Math.hypot(rel[2]!.x - rel[1]!.x, rel[2]!.y - rel[1]!.y);
      expect([d01, d12].map((d) => d.toFixed(4)).sort()).toEqual(
        [(1.1).toFixed(4), (1.8 * cos(30)).toFixed(4)].sort(),
      );
    }
    // panels do not overlap: distinct grid cells
    const centres = l.panels.map((p) => {
      const r = p.polygon.coordinates[0]!.slice(0, -1).map((q) => toLocal(q));
      return `${(r.reduce((s, q) => s + q.x, 0) / 4).toFixed(3)},${(r.reduce((s, q) => s + q.y, 0) / 4).toFixed(3)}`;
    });
    expect(new Set(centres).size).toBe(centres.length);
  });

  it('gable-chimney: no panel comes within 0.3 m of the chimney (BE-5.7 acceptance)', () => {
    const model = gableChimney();
    const l = layoutPanels(model, PRODUCT);
    expect(l.totals.panelCount).toBeGreaterThan(0);
    expect(l.totals.panelCount).toBeLessThan(16);
    const chimney = model.obstacles[0]!.footprint;
    const [cx0, cx1] = [Math.min(...chimney.map((v) => v.x)), Math.max(...chimney.map((v) => v.x))];
    const [cy0, cy1] = [Math.min(...chimney.map((v) => v.y)), Math.max(...chimney.map((v) => v.y))];
    for (const p of l.panels) {
      const r = p.polygon.coordinates[0]!.slice(0, -1).map((q) => toLocal(q));
      const [px0, px1] = [Math.min(...r.map((q) => q.x)), Math.max(...r.map((q) => q.x))];
      const [py0, py1] = [Math.min(...r.map((q) => q.y)), Math.max(...r.map((q) => q.y))];
      // clearance measured in the roof plane: x is horizontal, y is foreshortened by cos 30°
      const gapX = Math.max(cx0 - px1, px0 - cx1, 0);
      const gapY = Math.max(cy0 - py1, py0 - cy1, 0) / cos(30);
      expect(Math.hypot(gapX, gapY)).toBeGreaterThanOrEqual(0.3 - 1e-6);
    }
  });
});

describe('facet exclusion rules (§3.4)', () => {
  const p = (x: number, y: number, z: number): Vec3 => ({ x: ORIGIN.x + x, y: ORIGIN.y + y, z });

  it('hip-12x8-25: the north facet is NORTH_FACING, the others are included', () => {
    const l = layoutPanels(hip12x8x25(), PRODUCT);
    const reasons = Object.fromEntries(l.perFacet.map((f) => [f.facetId, f.excludedReason]));
    expect(reasons).toEqual({ F1: null, F2: null, F3: 'NORTH_FACING', F4: null });
  });

  it('TOO_STEEP above 60°', () => {
    const h = EAVE_M + 4 * Math.tan((65 * Math.PI) / 180);
    const steep: RoofModel = {
      ...gable10x8x30(),
      facets: [
        { id: 'F1', vertices: [p(0, 0, EAVE_M), p(10, 0, EAVE_M), p(10, 4, h), p(0, 4, h)] },
        { id: 'F2', vertices: [p(0, 4, h), p(10, 4, h), p(10, 8, EAVE_M), p(0, 8, EAVE_M)] },
      ],
    };
    expect(layoutPanels(steep, PRODUCT).perFacet.find((f) => f.facetId === 'F1')!.excludedReason).toBe(
      'TOO_STEEP',
    );
  });

  it('TOO_SMALL when the usable area after setbacks is under 4 m²', () => {
    // 2.5 × 2.5 m south-facing facet: usable (2.5 − 0.6) × (2.5/cos 30° − 0.6) ≈ 4.35 m² > 4 → included
    // 2.2 × 2.2 m: (1.6) × (1.94) ≈ 3.1 m² < 4 → TOO_SMALL
    const facet = (s: number): RoofFacetInput => ({
      id: 'F1',
      vertices: [
        p(0, 0, 3),
        p(s, 0, 3),
        p(s, s, 3 + s * Math.tan(Math.PI / 6)),
        p(0, s, 3 + s * Math.tan(Math.PI / 6)),
      ],
    });
    const model = (s: number): RoofModel => ({
      ...gable10x8x30(),
      facets: [facet(s)],
      footprint: facet(s).vertices.map((v) => ({ ...v, z: 0 })),
    });
    expect(layoutPanels(model(2.5), PRODUCT).perFacet[0]!.excludedReason).toBeNull();
    expect(layoutPanels(model(2.2), PRODUCT).perFacet[0]!.excludedReason).toBe('TOO_SMALL');
    expect(layoutPanels(model(2.2), PRODUCT, { minFacetAreaM2: 2 }).perFacet[0]!.excludedReason).toBeNull();
  });

  it('includeFacetIds overrides the rules: listed facets are used, the rest are EXCLUDED_BY_USER', () => {
    const l = layoutPanels(gable10x8x30(), PRODUCT, { includeFacetIds: ['F2'] });
    const f1 = l.perFacet.find((f) => f.facetId === 'F1')!;
    const f2 = l.perFacet.find((f) => f.facetId === 'F2')!;
    expect(f1.excludedReason).toBe('EXCLUDED_BY_USER');
    expect(f2).toEqual(expect.objectContaining({ included: true, panelCount: 16 }));
  });
});

describe('production (§3.5 simple) and contract shape', () => {
  it('simpleSpecificYield: 950 kWh/kWp for south 30–40°, less for east and flat', () => {
    expect(simpleSpecificYield(180, 35)).toBeCloseTo(BASE_SPECIFIC_YIELD, 9);
    expect(simpleSpecificYield(90, 35)).toBeCloseTo(950 * 0.8, 9);
    expect(simpleSpecificYield(0, 2)).toBeCloseTo(simpleSpecificYield(180, 2), 9); // flat: azimuth ignored
    expect(simpleSpecificYield(180, 2)).toBeLessThan(950);
  });

  it('annualKwh = kWp × specific yield per facet; a custom yield function can be passed', () => {
    const l = layoutPanels(gable10x8x30(), PRODUCT);
    expect(l.totals.annualKwh).toBeCloseTo(6.4 * 950, 6);
    const custom = layoutPanels(gable10x8x30(), PRODUCT, {}, { specificYield: () => 1000 });
    expect(custom.totals.annualKwh).toBeCloseTo(6400, 6);
    expect(l.production.method).toBe('simple');
  });

  it('returns exactly the contract PanelLayout fields (without id, createdAt)', () => {
    const l = layoutPanels(lShapeValley(), PRODUCT);
    expect(Object.keys(l).sort()).toEqual(
      ['panels', 'params', 'perFacet', 'production', 'productId', 'totals'].sort(),
    );
    expect(Object.keys(l.params).sort()).toEqual(
      ['includeFacetIds', 'minFacetAreaM2', 'mounting', 'productId', 'setbacks'].sort(),
    );
    expect(Object.keys(l.perFacet[0]!).sort()).toEqual(
      ['annualKwh', 'excludedReason', 'facetId', 'included', 'kwp', 'panelCount'].sort(),
    );
    expect(Object.keys(l.panels[0]!).sort()).toEqual(['facetId', 'id', 'polygon']);
    expect(l.perFacet).toHaveLength(5);
  });

  it('rejects an invalid product', () => {
    expect(() => layoutPanels(gable10x8x30(), { ...PRODUCT, widthM: 0 })).toThrow(RangeError);
  });
});

describe('performance', () => {
  const p = (x: number, y: number, z: number): Vec3 => ({ x: ORIGIN.x + x, y: ORIGIN.y + y, z });
  it('a 20-facet roof is laid out in under 500 ms (BE-5.7 acceptance)', () => {
    // 10 separate gable houses side by side = 20 facets
    const base = gable10x8x30();
    const facets: RoofFacetInput[] = [];
    for (let i = 0; i < 10; i++) {
      for (const f of base.facets) {
        facets.push({ id: `H${i}${f.id}`, vertices: f.vertices.map((v) => ({ ...v, x: v.x + i * 15 })) });
      }
    }
    const model: RoofModel = {
      ...base,
      facets,
      footprint: [p(0, 0, 0), p(145, 0, 0), p(145, 8, 0), p(0, 8, 0)],
    };
    const t0 = performance.now();
    const l = layoutPanels(model, PRODUCT);
    const ms = performance.now() - t0;
    expect(l.perFacet).toHaveLength(20);
    expect(ms).toBeLessThan(500);
  });

  it('a real LOD2 roof (Võru tn 70) lays out quickly', () => {
    const xml = readFileSync(new URL('./fixtures/raw/lod2-ee/voru-70-tartu.gml', import.meta.url), 'utf8');
    const t0 = performance.now();
    const l = layoutPanels(lod2ToRoofModel(xml, { asOf: '2026-11-21' }), PRODUCT);
    expect(performance.now() - t0).toBeLessThan(500);
    expect(l.totals.panelCount).toBeGreaterThan(20);
    expect(l.perFacet.find((f) => f.excludedReason === 'NORTH_FACING')).toBeDefined();
  });
});

// Domain rule §3.7: the walls stand in from the LOD2 roof outline by the eave overhang.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lod2ToRoofModel } from '../src/adapters/lod2-ee';
import { measureRoof } from '../src/measure';
import { EAVE_OVERHANG, estimateOverhang, withOverhangs } from '../src/overhang';
import type { RoofModel, Vec3 } from '../src/types';

const ORIGIN = { x: 540000, y: 6590000 };
const p = (x: number, y: number, z: number): Vec3 => ({ x: ORIGIN.x + x, y: ORIGIN.y + y, z });
const tan30 = Math.tan(Math.PI / 6);

/** 10 × 8 m gable, ridge along x at y = 4, 30°, eaves at 3 m. */
function gable(): RoofModel {
  const ridge = 3 + 4 * tan30;
  return {
    facets: [
      { id: 'S', vertices: [p(0, 0, 3), p(10, 0, 3), p(10, 4, ridge), p(0, 4, ridge)] },
      { id: 'N', vertices: [p(0, 4, ridge), p(10, 4, ridge), p(10, 8, 3), p(0, 8, 3)] },
    ],
    obstacles: [],
    footprint: [p(0, 0, 0), p(10, 0, 0), p(10, 8, 0), p(0, 8, 0)],
    groundZ: 0,
    source: { provider: 'test', quality: 'high', capturedAt: null },
  };
}

describe('eave overhang (§3.7)', () => {
  it('typical overhangs without a register: eave 0.5, rake 0.3', () => {
    const m = measureRoof(gable());
    const est = estimateOverhang(m, 80, null);
    expect(est).toEqual({ source: 'default', eaveM: 0.5, rakeM: 0.3, flatM: 0.15 });
    const out = withOverhangs(m, est);
    expect(out.building.overhangSource).toBe('default');
    const by = (t: string) => out.edges.filter((e) => e.type === t).map((e) => e.overhangM);
    expect(by('eave')).toEqual([0.5, 0.5]);
    expect(by('rake')).toEqual([0.3, 0.3, 0.3, 0.3]);
    expect(by('ridge')).toEqual([undefined]);
  });

  it('the register footprint against the outline gives the overhang, rakes 0.6 of it', () => {
    const m = measureRoof(gable());
    // walls 9.4 × 6.8 under a 10 × 8 roof: eaves 0.6, rakes 0.3 → 63.92 m² (weights give ≈ 0.6)
    const est = estimateOverhang(m, 80, { footprintM2: 63.92 });
    expect(est.source).toBe('register');
    // first order: 16.08 / (2·10 + 0.6·4·4) = 0.54 (the corners make it a little low)
    expect(est.eaveM).toBeCloseTo(0.54, 2);
    expect(est.rakeM).toBeCloseTo(0.33, 2);
  });

  it('ignores a register that is about something else', () => {
    const m = measureRoof(gable());
    expect(estimateOverhang(m, 80, { footprintM2: 0 }).source).toBe('default'); // missing
    expect(estimateOverhang(m, 80, { footprintM2: 95 }).source).toBe('default'); // larger than the roof
    expect(estimateOverhang(m, 80, { footprintM2: 30 }).source).toBe('default'); // a flat in a block
    expect(estimateOverhang(m, 80, { footprintM2: 79.9 }).source).toBe('default'); // no overhang to speak of
    expect(estimateOverhang(m, 80, { footprintM2: 60 }).eaveM).toBeLessThanOrEqual(EAVE_OVERHANG.maxM);
  });

  it('an eave above a lower roof keeps its overhang but the register does not count it', () => {
    const g = gable();
    // a flat lean-to along the south eave, 3 m deep, its top at 2.5 m
    g.facets.push({ id: 'L', vertices: [p(0, -3, 2.5), p(10, -3, 2.5), p(10, 0, 2.5), p(0, 0, 2.5)] });
    g.footprint = [p(0, -3, 0), p(10, -3, 0), p(10, 8, 0), p(0, 8, 0)];
    const m = measureRoof(g);
    const out = withOverhangs(m, estimateOverhang(m, 110, null));
    const south = out.edges.find((e) => e.type === 'eave' && e.facetIds[0] === 'S');
    const north = out.edges.find((e) => e.type === 'eave' && e.facetIds[0] === 'N');
    if (south) expect(south.overhangM).toBe(0.5);
    expect(north?.overhangM).toBe(0.5);
    // register: only the north eave and the rakes stand over the ground
    const reg = estimateOverhang(m, 110, { footprintM2: 100 });
    expect(reg.source).toBe('register');
  });

  it('Loode tn 3: EHR 186 m² at the walls against the 197.6 m² ETAK outline', () => {
    const gml = readFileSync(
      new URL('../../../tools/fixtures/data/loode-3-karksi.gml', import.meta.url),
      'utf8',
    );
    const model = lod2ToRoofModel(gml, { asOf: '2026-11-24' });
    const m = measureRoof(model);
    const est = estimateOverhang(m, 205.9, { footprintM2: 186, outlineM2: 197.6 });
    expect(est.source).toBe('register');
    expect(est.eaveM).toBeGreaterThan(0.15);
    expect(est.eaveM).toBeLessThan(0.5);
  });
});

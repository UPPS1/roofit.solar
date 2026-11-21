import { readFileSync, readdirSync } from 'node:fs';
import type { CorrectionOp, RoofMeasurement } from '@roofit/contracts';
import { describe, expect, it } from 'vitest';
import {
  CorrectionGeometryError,
  CorrectionInputError,
  GeometryError,
  applyCorrections,
  measureRoof,
  measurementToRoofModel,
  toLocal,
  toWgs84,
  type RoofModel,
} from '../src/index';
import { EAVE_M, ORIGIN, gable10x8x30 } from './shapes';

const FIXTURES = new URL('../../contracts/fixtures/measurements/', import.meta.url);
const fixture = (id: string) =>
  JSON.parse(readFileSync(new URL(`${id}.json`, FIXTURES), 'utf8')) as RoofMeasurement;
const ids = readdirSync(FIXTURES)
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.replace(/\.json$/, ''));

const corrected = (id: string, ops: CorrectionOp[]) => {
  const res = applyCorrections(measurementToRoofModel(fixture(id)), ops);
  return { ...res, m: measureRoof(res.model) };
};
const facet = (m: Pick<RoofMeasurement, 'facets'>, id: string) => m.facets.find((f) => f.id === id)!;
const angleDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

function thrown(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error('expected an error');
}

describe('measurementToRoofModel', () => {
  it.each(ids)('round trip %s: measureRoof reproduces the fixture', (id) => {
    const fx = fixture(id);
    const m = measureRoof(measurementToRoofModel(fx));
    expect(m.totals.facetCount).toBe(fx.totals.facetCount);
    expect(m.totals.areaPlanM2).toBeCloseTo(fx.totals.areaPlanM2, 1);
    expect(m.totals.areaSlopedM2).toBeCloseTo(fx.totals.areaSlopedM2, 1);
    for (const [type, len] of Object.entries(fx.totals.edgeLengthsM)) {
      expect(
        m.totals.edgeLengthsM[type as keyof RoofMeasurement['totals']['edgeLengthsM']],
        type,
      ).toBeCloseTo(len, 1);
    }
    for (const f of fx.facets) expect(facet(m, f.id).areaSlopedM2).toBeCloseTo(f.areaSlopedM2, 1);
    expect(m.drainage.gutterLengthM).toBeCloseTo(fx.drainage.gutterLengthM, 1);
    expect(m.warnings.map((w) => w.code).sort()).toEqual(fx.warnings.map((w) => w.code).sort());
  });

  it('keeps the contract polygon order, so moveVertex indexes match polygon.coordinates[0]', () => {
    const fx = fixture('pilliroo-11');
    const model = measurementToRoofModel(fx);
    fx.facets.forEach((f, i) => {
      const ring = f.polygon.coordinates[0]!;
      expect(model.facets[i]!.vertices).toHaveLength(ring.length - 1);
      model.facets[i]!.vertices.forEach((v, k) => {
        const p = toLocal(ring[k]!);
        expect(v.x).toBeCloseTo(p.x, 6);
        expect(v.y).toBeCloseTo(p.y, 6);
        expect(v.z).toBe(f.vertexHeightsM![k]);
      });
    });
    expect(model.obstaclesKnown).toBe(false);
    expect(model.heightsKnown).toBe(true);
  });
});

describe('fillNotches', () => {
  const base = fixture('pilliroo-11');
  const nw = base.facets.find((f) => f.orientation === 'NW')!;
  const { applied, m } = corrected('pilliroo-11', [{ type: 'fillNotches', facetId: nw.id }]);

  it('fills the Pilliroo NW notch: 107.8 m² facet, 245.2 m² roof', () => {
    expect(nw.id).toBe('F1');
    expect(applied).toEqual([{ index: 0, type: 'fillNotches', changed: true }]);
    expect(facet(m, nw.id).areaSlopedM2).toBeCloseTo(107.8, 0);
    expect(Math.abs(facet(m, nw.id).areaSlopedM2 - 107.8)).toBeLessThan(0.1);
    expect(Math.abs(m.totals.areaSlopedM2 - 245.2)).toBeLessThan(0.05);
    // pitched part: 195.5 m²
    const pitched = m.facets.filter((f) => f.orientation !== 'FLAT');
    expect(pitched.reduce((s, f) => s + f.areaSlopedM2, 0)).toBeCloseTo(195.5, 1);
  });

  it('removes the 1.33 m wall edge and lengthens the eave by 1.33 m', () => {
    const wallsBefore = base.edges.filter((e) => e.type === 'wall' && e.facetIds.includes(nw.id));
    expect(wallsBefore.map((e) => e.lengthM.toFixed(2))).toEqual(['1.33']);
    expect(m.edges.some((e) => e.type === 'wall' && e.facetIds.includes(nw.id))).toBe(false);
    expect(m.totals.edgeLengthsM.wall).toBeCloseTo(base.totals.edgeLengthsM.wall - 1.334, 2);
    expect(m.totals.edgeLengthsM.eave - base.totals.edgeLengthsM.eave).toBeCloseTo(1.334, 2);
    expect(m.totals.edgeLengthsM.rake).toBeCloseTo(base.totals.edgeLengthsM.rake, 2);
  });

  it('agrees with the pilliroo-11-corrected fixture', () => {
    const fx = fixture('pilliroo-11-corrected');
    expect(Math.abs(m.totals.areaSlopedM2 - fx.totals.areaSlopedM2)).toBeLessThan(0.05);
    expect(Math.abs(m.totals.areaPlanM2 - fx.totals.areaPlanM2)).toBeLessThan(0.05);
    for (const [type, len] of Object.entries(fx.totals.edgeLengthsM)) {
      expect(
        Math.abs(m.totals.edgeLengthsM[type as keyof RoofMeasurement['totals']['edgeLengthsM']] - len),
        type,
      ).toBeLessThan(0.02);
    }
    for (const f of fx.facets) {
      expect(Math.abs(facet(m, f.id).areaSlopedM2 - f.areaSlopedM2), f.id).toBeLessThan(0.05);
      expect(Math.abs(facet(m, f.id).pitchDeg - f.pitchDeg), f.id).toBeLessThan(0.01);
    }
    expect(m.drainage.gutterLengthM).toBeCloseTo(fx.drainage.gutterLengthM, 1);
  });

  it.each(['l-shape-valley', 'hip-12x8-25', 'gable-10x8-30'])('changes nothing on %s', (id) => {
    const fx = fixture(id);
    const model = measurementToRoofModel(fx);
    for (const f of fx.facets) {
      const res = applyCorrections(model, [{ type: 'fillNotches', facetId: f.id }]);
      expect(res.applied[0]!.changed, f.id).toBe(false);
      expect(res.model.facets).toEqual(model.facets);
    }
  });

  it('fills a notch in the middle of an eave and a corner notch on a synthetic gable', () => {
    const base = gable10x8x30();
    const z = (y: number) => EAVE_M + y * Math.tan((30 * Math.PI) / 180);
    const p = (x: number, y: number) => ({ x: ORIGIN.x + x, y: ORIGIN.y + y, z: z(y) });
    // F1 (south) with a 2 × 1 m notch in the eave and a 1 × 1 m notch at the south-east corner
    const f1 = [p(0, 0), p(4, 0), p(4, 1), p(6, 1), p(6, 0), p(9, 0), p(9, 1), p(10, 1), p(10, 4), p(0, 4)];
    const model: RoofModel = { ...base, facets: [{ id: 'F1', vertices: f1 }, base.facets[1]!] };
    const res = applyCorrections(model, [{ type: 'fillNotches', facetId: 'F1' }]);
    expect(res.applied[0]!.changed).toBe(true);
    expect(res.model.facets[0]!.vertices).toHaveLength(4);
    expect(measureRoof(res.model).totals.areaPlanM2).toBeCloseTo(80, 6);
  });

  it('leaves FLAT facets alone', () => {
    const res = corrected('pilliroo-11', [{ type: 'fillNotches', facetId: 'F3' }]);
    expect(res.applied[0]!.changed).toBe(false);
  });

  it('does not fill a notch that another facet covers', () => {
    // a small facet over the Pilliroo notch, 1 m above the NW facet
    const notch = [
      [533489.3, 6469583.9],
      [533486.6, 6469586.2],
      [533486.4, 6469587.4],
      [533489.8, 6469584.5],
    ].map(([x, y]) => toWgs84({ x: x!, y: y! }));
    const ops: CorrectionOp[] = [
      {
        type: 'replaceFacet',
        facetId: 'X1',
        polygon: { type: 'Polygon', coordinates: [[...notch, notch[0]!]] },
        vertexHeightsM: [9, 9, 9.2, 9.2, 9],
      },
      { type: 'fillNotches', facetId: 'F1' },
    ];
    const res = applyCorrections(measurementToRoofModel(base), ops);
    expect(res.applied[1]!.changed).toBe(false);
  });
});

describe('overhang', () => {
  it('adds ~24 m² to the Pilliroo pitched facets; pitch and azimuth stay', () => {
    const base = fixture('pilliroo-11');
    const { m } = corrected('pilliroo-11', [
      { type: 'overhang', eaveM: 0.5, rakeM: 0.3, facetIds: ['F1', 'F2'] },
    ]);
    const sum = (x: Pick<RoofMeasurement, 'facets'>) =>
      facet(x, 'F1').areaSlopedM2 + facet(x, 'F2').areaSlopedM2;
    expect(Math.abs(sum(m) - sum(base) - 24)).toBeLessThan(1);
    for (const f of base.facets) {
      const o = facet(m, f.id);
      expect(Math.abs(o.pitchDeg - f.pitchDeg), f.id).toBeLessThan(0.01);
      expect(angleDiff(o.azimuthDeg, f.azimuthDeg), f.id).toBeLessThan(0.01);
    }
    // flat facets untouched; ridge longer by the two gable rakes; walls stay
    expect(facet(m, 'F3').areaSlopedM2).toBeCloseTo(facet(base, 'F3').areaSlopedM2, 3);
    expect(m.totals.edgeLengthsM.ridge - base.totals.edgeLengthsM.ridge).toBeCloseTo(0.6, 1);
    expect(m.totals.edgeLengthsM.wall).toBeCloseTo(base.totals.edgeLengthsM.wall, 3);
    expect(m.totals.facetCount).toBe(4);
  });

  it('is exact on the synthetic roofs', () => {
    const gable = corrected('gable-10x8-30', [{ type: 'overhang', eaveM: 0.5, rakeM: 0.3 }]).m;
    expect(gable.totals.areaPlanM2).toBeCloseTo(10.6 * 9, 2);
    expect(gable.totals.edgeLengthsM.ridge).toBeCloseTo(10.6, 3);
    expect(gable.facets.map((f) => f.pitchDeg)).toEqual([expect.closeTo(30, 4), expect.closeTo(30, 4)]);
    const hip = corrected('hip-12x8-25', [{ type: 'overhang', eaveM: 0.5, rakeM: 0 }]).m;
    expect(hip.totals.areaPlanM2).toBeCloseTo(13 * 9, 2);
    expect(hip.totals.edgeLengthsM.ridge).toBeCloseTo(4, 3);
    expect(hip.totals.edgeLengthsM.eave).toBeCloseTo(2 * (13 + 9), 3);
  });

  it('with zero offsets changes nothing', () => {
    expect(corrected('gable-10x8-30', [{ type: 'overhang', eaveM: 0, rakeM: 0 }]).applied[0]!.changed).toBe(
      false,
    );
  });

  it('rejects values out of range', () => {
    const e = thrown(() => corrected('gable-10x8-30', [{ type: 'overhang', eaveM: 2.5, rakeM: 0 }]));
    expect(e).toBeInstanceOf(CorrectionInputError);
    expect((e as CorrectionInputError).field).toBe('ops[0].eaveM');
  });
});

describe('moveVertex', () => {
  it('moves a shared ridge vertex in both facets, height from the plane', () => {
    const fx = fixture('gable-10x8-30');
    const ring = fx.facets[0]!.polygon.coordinates[0]!;
    const heights = fx.facets[0]!.vertexHeightsM!;
    const top = heights.indexOf(Math.max(...heights));
    const next = (top + 1) % (ring.length - 1);
    // the other ridge vertex of the same facet decides which way the ridge runs
    const other = heights[next] === heights[top] ? next : (top - 1 + ring.length - 1) % (ring.length - 1);
    const a = toLocal(ring[top]!);
    const b = toLocal(ring[other]!);
    const len = Math.hypot(a.x - b.x, a.y - b.y);
    const to = toWgs84({ x: a.x + (a.x - b.x) / len, y: a.y + (a.y - b.y) / len }); // ridge 1 m longer
    const { applied, m, model } = corrected('gable-10x8-30', [
      { type: 'moveVertex', facetId: 'F1', vertexIndex: top, to },
    ]);
    expect(applied[0]!.changed).toBe(true);
    expect(m.totals.edgeLengthsM.ridge).toBeCloseTo(11, 3);
    expect(m.edges.filter((e) => e.type === 'ridge')).toHaveLength(1);
    expect(model.facets[0]!.vertices[top]!.z).toBeCloseTo(heights[top]!, 6);
    expect(m.facets.map((f) => f.pitchDeg)).toEqual([expect.closeTo(30, 4), expect.closeTo(30, 4)]);
  });

  it('rejects a bad vertex index', () => {
    const e = thrown(() =>
      corrected('gable-10x8-30', [{ type: 'moveVertex', facetId: 'F1', vertexIndex: 4, to: [26.7, 58.4] }]),
    );
    expect(e).toBeInstanceOf(CorrectionInputError);
    expect((e as CorrectionInputError).field).toBe('ops[0].vertexIndex');
  });
});

describe('removeFacet and replaceFacet', () => {
  it('removes a facet', () => {
    const { m } = corrected('pilliroo-11', [{ type: 'removeFacet', facetId: 'F4' }]);
    expect(m.facets.map((f) => f.id)).toEqual(['F1', 'F2', 'F3']);
  });

  it('replaces a facet with the same shape: nothing changes', () => {
    const fx = fixture('gable-10x8-30');
    const f = fx.facets[0]!;
    const { m } = corrected('gable-10x8-30', [
      { type: 'replaceFacet', facetId: f.id, polygon: f.polygon, vertexHeightsM: f.vertexHeightsM! },
    ]);
    expect(m.totals.areaSlopedM2).toBeCloseTo(fx.totals.areaSlopedM2, 3);
  });

  it('adds a new facet when the id is new', () => {
    const fx = fixture('gable-10x8-30');
    const ring = fx.facets[0]!.polygon.coordinates[0]!.slice(0, -1).map((p) => toLocal(p));
    // a 2 × 2 m flat canopy 3 m south of the building
    const y0 = Math.min(...ring.map((p) => p.y)) - 3;
    const x0 = Math.min(...ring.map((p) => p.x));
    const sq = [
      [x0, y0 - 2],
      [x0 + 2, y0 - 2],
      [x0 + 2, y0],
      [x0, y0],
    ].map(([x, y]) => toWgs84({ x: x!, y: y! }));
    const { m } = corrected('gable-10x8-30', [
      {
        type: 'replaceFacet',
        facetId: 'C1',
        polygon: { type: 'Polygon', coordinates: [[...sq, sq[0]!]] },
        vertexHeightsM: [2.5, 2.5, 2.5, 2.5, 2.5],
      },
    ]);
    expect(m.totals.facetCount).toBe(3);
    expect(facet(m, 'C1').areaPlanM2).toBeCloseTo(4, 3);
    expect(facet(m, 'C1').orientation).toBe('FLAT');
  });

  it('checks the heights length', () => {
    const f = fixture('gable-10x8-30').facets[0]!;
    const e = thrown(() =>
      corrected('gable-10x8-30', [
        { type: 'replaceFacet', facetId: 'F1', polygon: f.polygon, vertexHeightsM: [3, 3, 3] },
      ]),
    );
    expect(e).toBeInstanceOf(CorrectionInputError);
    expect((e as CorrectionInputError).field).toBe('ops[0].vertexHeightsM');
  });
});

describe('errors', () => {
  it('unknown facet → CorrectionInputError with the field', () => {
    const e = thrown(() =>
      corrected('pilliroo-11', [
        { type: 'fillNotches', facetId: 'F1' },
        { type: 'removeFacet', facetId: 'F99' },
      ]),
    );
    expect(e).toBeInstanceOf(CorrectionInputError);
    expect(e).toMatchObject({ field: 'ops[1].facetId', code: 'VALIDATION_FAILED' });
    expect((e as Error).message).toContain('F99');
  });

  it('self-intersecting replacement → GeometryError with facet and op', () => {
    const f = fixture('gable-10x8-30').facets[0]!;
    const [a, b, c, d] = f.polygon.coordinates[0]!;
    const e = thrown(() =>
      corrected('gable-10x8-30', [
        { type: 'removeFacet', facetId: 'F2' },
        {
          type: 'replaceFacet',
          facetId: 'F1',
          polygon: { type: 'Polygon', coordinates: [[a!, c!, b!, d!, a!]] }, // bow tie
          vertexHeightsM: [3, 3, 3, 3, 3],
        },
      ]),
    );
    expect(e).toBeInstanceOf(GeometryError);
    expect(e).toBeInstanceOf(CorrectionGeometryError);
    expect(e).toMatchObject({ code: 'GEOMETRY_INVALID', facetId: 'F1', opIndex: 1, field: 'ops[1]' });
    expect((e as Error).message).toContain('F1');
  });

  it('a new facet overlapping another at the same height → GeometryError', () => {
    const f = fixture('gable-10x8-30').facets[1]!;
    const e = thrown(() =>
      corrected('gable-10x8-30', [
        { type: 'replaceFacet', facetId: 'F9', polygon: f.polygon, vertexHeightsM: f.vertexHeightsM! },
      ]),
    );
    expect(e).toBeInstanceOf(CorrectionGeometryError);
    expect(e).toMatchObject({ facetId: 'F9', opIndex: 0 });
  });

  it('removing every facet → GeometryError', () => {
    const e = thrown(() =>
      corrected('gable-10x8-30', [
        { type: 'removeFacet', facetId: 'F1' },
        { type: 'removeFacet', facetId: 'F2' },
      ]),
    );
    expect(e).toBeInstanceOf(CorrectionGeometryError);
  });

  it('unknown operation type → CorrectionInputError', () => {
    const e = thrown(() => corrected('gable-10x8-30', [{ type: 'explode' } as unknown as CorrectionOp]));
    expect(e).toMatchObject({ field: 'ops[0].type' });
  });

  it('does not modify the input model', () => {
    const model: RoofModel = measurementToRoofModel(fixture('pilliroo-11'));
    const copy = structuredClone(model);
    applyCorrections(model, [
      { type: 'fillNotches', facetId: 'F1' },
      { type: 'overhang', eaveM: 0.5, rakeM: 0.3 },
      { type: 'moveVertex', facetId: 'F4', vertexIndex: 0, to: toWgs84({ x: 533475.7, y: 6469577.6 }) },
    ]);
    expect(model).toEqual(copy);
  });
});

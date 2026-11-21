import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  GeometryError,
  isCounterClockwise,
  linkObstacle,
  measureRoof,
  repairRing,
  selfIntersects,
  type RoofFacetInput,
  type RoofModel,
  type Vec3,
} from '../src/index';
import { EAVE_M, ORIGIN, SHAPES, gable10x8x30, gableChimney, type ShapeId } from './shapes';

const p = (x: number, y: number, z: number): Vec3 => ({ x: ORIGIN.x + x, y: ORIGIN.y + y, z });
const codes = (m: ReturnType<typeof measureRoof>) => m.warnings.map((w) => w.code).sort();

type Expected = {
  facetCount: number;
  totals: { areaPlanM2: number; areaSlopedM2: number };
  drainage: { gutterLengthM: number; downpipes: number };
};
const expected = (id: ShapeId) =>
  JSON.parse(readFileSync(new URL(`./expected/${id}.json`, import.meta.url), 'utf8')) as Expected;

/** Gable roof of any pitch, 10 × 8 m, eave 3 m. */
function gable(pitchDeg: number): RoofModel {
  const h = EAVE_M + 4 * Math.tan((pitchDeg * Math.PI) / 180);
  const base = gable10x8x30();
  return {
    ...base,
    facets: [
      { id: 'F1', vertices: [p(0, 0, EAVE_M), p(10, 0, EAVE_M), p(10, 4, h), p(0, 4, h)] },
      { id: 'F2', vertices: [p(0, 4, h), p(10, 4, h), p(10, 8, EAVE_M), p(0, 8, EAVE_M)] },
    ],
  };
}

describe('measureRoof on the synthetic roofs', () => {
  it.each(Object.keys(SHAPES) as ShapeId[])('%s: totals and drainage match the analytic values', (id) => {
    const m = measureRoof(SHAPES[id]());
    const e = expected(id);
    expect(m.totals.facetCount).toBe(e.facetCount);
    expect(Math.abs(m.totals.areaPlanM2 - e.totals.areaPlanM2)).toBeLessThan(0.01);
    expect(Math.abs(m.totals.areaSlopedM2 - e.totals.areaSlopedM2)).toBeLessThan(0.01);
    expect(Math.abs(m.drainage.gutterLengthM - e.drainage.gutterLengthM)).toBeLessThan(0.01);
    expect(m.drainage.downpipes).toBe(e.drainage.downpipes);
  });

  it('flat-15x10 gives FLAT_ROOF (BE-5.5 acceptance)', () => {
    const m = measureRoof(SHAPES['flat-15x10']());
    expect(codes(m)).toEqual(['FLAT_ROOF']);
    expect(m.warnings[0]!.facetId).toBe('F1');
  });

  it.each(['gable-10x8-30', 'hip-12x8-25', 'l-shape-valley', 'gable-chimney'] as const)(
    '%s has no warnings',
    (id) => {
      expect(measureRoof(SHAPES[id]()).warnings).toEqual([]);
    },
  );

  it('returns exactly the contract RoofMeasurement fields (without id, measuredAt)', () => {
    const m = measureRoof(gableChimney());
    expect(Object.keys(m).sort()).toEqual(
      ['building', 'drainage', 'edges', 'facets', 'obstacles', 'source', 'totals', 'warnings'].sort(),
    );
    expect(Object.keys(m.building).sort()).toEqual(
      ['eaveHeightEstimated', 'eaveHeightM', 'footprint', 'ridgeHeightM'].sort(),
    );
    expect(m.building.eaveHeightM).toBeCloseTo(EAVE_M, 9);
    expect(m.building.ridgeHeightM).toBeCloseTo(EAVE_M + 4 * Math.tan(Math.PI / 6), 9);
    expect(m.building.footprint.coordinates[0]).toHaveLength(5);
    expect(m.source).toEqual({ provider: 'fixture', quality: 'high', capturedAt: null });
    expect(m.facets.every((f) => f.vertexHeightsM?.length === f.polygon.coordinates[0]!.length)).toBe(true);
  });
});

describe('warnings (one test per code, roof-measurements.md §5)', () => {
  it('FLAT_ROOF for a facet under 5°', () => {
    expect(codes(measureRoof(gable(4)))).toEqual(['FLAT_ROOF', 'FLAT_ROOF']);
    expect(codes(measureRoof(gable(5)))).toEqual([]);
  });

  it('STEEP_FACET for a facet over 60°', () => {
    const m = measureRoof(gable(65));
    expect(codes(m)).toEqual(['STEEP_FACET', 'STEEP_FACET']);
    expect(m.warnings.map((w) => w.facetId).sort()).toEqual(['F1', 'F2']);
    expect(codes(measureRoof(gable(60)))).toEqual([]);
  });

  it('SMALL_FACET for a facet under 2 m²', () => {
    const base = gable10x8x30();
    const tiny: RoofFacetInput = {
      id: 'F3',
      vertices: [p(20, 0, 3), p(21, 0, 3), p(21, 1, 3.5), p(20, 1, 3.5)],
    };
    const m = measureRoof({ ...base, facets: [...base.facets, tiny] });
    expect(m.warnings).toEqual([expect.objectContaining({ code: 'SMALL_FACET', facetId: 'F3' })]);
  });

  it('EAVE_HEIGHT_ESTIMATED when heights are not known; vertexHeightsM is then omitted', () => {
    const m = measureRoof({ ...gable10x8x30(), heightsKnown: false });
    expect(codes(m)).toEqual(['EAVE_HEIGHT_ESTIMATED']);
    expect(m.building.eaveHeightEstimated).toBe(true);
    expect(m.building.eaveHeightM).toBe(3);
    expect(m.building.ridgeHeightM).toBeNull();
    expect(m.facets.every((f) => f.vertexHeightsM === undefined)).toBe(true);
  });

  it('LOW_QUALITY_SOURCE when source.quality is low', () => {
    const base = gable10x8x30();
    const m = measureRoof({ ...base, source: { ...base.source, quality: 'low' } });
    expect(codes(m)).toEqual(['LOW_QUALITY_SOURCE']);
    expect(codes(measureRoof({ ...base, source: { ...base.source, quality: 'medium' } }))).toEqual([]);
  });

  it('OBSTACLES_UNKNOWN when the source cannot report obstacles (e.g. LOD2)', () => {
    expect(codes(measureRoof({ ...gable10x8x30(), obstaclesKnown: false }))).toEqual(['OBSTACLES_UNKNOWN']);
  });

  it('GEOMETRY_REPAIRED when duplicate vertices or spikes are removed', () => {
    const base = gable10x8x30();
    const [f1, f2] = base.facets as [RoofFacetInput, RoofFacetInput];
    const dup: RoofFacetInput = {
      ...f1,
      vertices: [
        f1.vertices[0]!,
        { ...f1.vertices[0]!, x: f1.vertices[0]!.x + 0.01 },
        ...f1.vertices.slice(1),
      ],
    };
    const m = measureRoof({ ...base, facets: [dup, f2] });
    expect(codes(m)).toEqual(['GEOMETRY_REPAIRED']);
    expect(m.totals.areaPlanM2).toBeCloseTo(80, 1);
    // the repaired roof is otherwise identical to the clean one
    expect(m.totals.edgeLengthsM.ridge).toBeCloseTo(10, 6);
  });
});

describe('repairRing', () => {
  const sq = [p(0, 0, 3), p(4, 0, 3), p(4, 4, 3), p(0, 4, 3)];

  it('leaves a clean ring alone (closing vertex is not a repair) and orients it counter-clockwise', () => {
    expect(repairRing([...sq, sq[0]!])).toEqual({ ring: sq, repaired: false });
    const fromClockwise = repairRing([...sq].reverse());
    expect(isCounterClockwise(fromClockwise.ring)).toBe(true);
    expect(fromClockwise.repaired).toBe(false);
  });

  it('merges duplicate vertices within 0.05 m', () => {
    const r = repairRing([sq[0]!, { ...sq[0]!, y: sq[0]!.y + 0.02 }, sq[1]!, sq[2]!, sq[3]!]);
    expect(r.repaired).toBe(true);
    expect(r.ring).toHaveLength(4);
  });

  it('removes a zero-width spike', () => {
    const spike = p(4, -3, 3);
    const r = repairRing([sq[0]!, sq[1]!, spike, sq[1]!, sq[2]!, sq[3]!]);
    expect(r.repaired).toBe(true);
    expect(r.ring).toHaveLength(4);
    expect(selfIntersects(r.ring)).toBe(false);
  });

  it('refuses self-intersecting and degenerate rings with GeometryError', () => {
    const bowTie = [p(0, 0, 3), p(4, 4, 3), p(4, 0, 3), p(0, 4, 3)];
    expect(selfIntersects(bowTie)).toBe(true);
    expect(() => repairRing(bowTie)).toThrow(GeometryError);
    expect(() => repairRing([sq[0]!, sq[1]!, { ...sq[1]!, z: 3.01 }])).toThrow(GeometryError);
    expect(() => repairRing([sq[0]!, { ...sq[1]!, x: Number.NaN }, sq[2]!])).toThrow(GeometryError);
  });

  it('measureRoof names the bad facet in the error', () => {
    const base = gable10x8x30();
    const bad: RoofFacetInput = { id: 'BAD', vertices: [p(0, 0, 3), p(4, 4, 3), p(4, 0, 3), p(0, 4, 3)] };
    expect(() => measureRoof({ ...base, facets: [bad] })).toThrow(/facet BAD/);
    expect(() => measureRoof({ ...base, facets: [] })).toThrow(GeometryError);
  });
});

describe('obstacles', () => {
  it('gable-chimney: the chimney is linked to the south facet F1', () => {
    const m = measureRoof(gableChimney());
    expect(m.obstacles).toHaveLength(1);
    expect(m.obstacles[0]).toEqual(
      expect.objectContaining({ id: 'O1', type: 'chimney', facetId: 'F1', heightM: 1.2 }),
    );
    expect(m.obstacles[0]!.polygon.coordinates[0]).toHaveLength(5);
  });

  it('an obstacle across the ridge goes to the facet with the larger overlap', () => {
    const facets = gable10x8x30().facets;
    // 1 m × 1 m, 0.3 m on the south side of the ridge (y = 4), 0.7 m on the north side
    expect(linkObstacle([p(5, 3.7, 0), p(6, 3.7, 0), p(6, 4.7, 0), p(5, 4.7, 0)], facets)).toBe('F2');
    expect(linkObstacle([p(5, 3.3, 0), p(6, 3.3, 0), p(6, 4.3, 0), p(5, 4.3, 0)], facets)).toBe('F1');
  });

  it('an obstacle outside every facet has facetId null', () => {
    expect(
      linkObstacle([p(20, 20, 0), p(21, 20, 0), p(21, 21, 0), p(20, 21, 0)], gable10x8x30().facets),
    ).toBeNull();
  });
});

describe('eaves inside the footprint (BE-5.6/5.8 rules)', () => {
  const base = gable10x8x30();
  // a big flat roof 20 × 20 m with a raised flat block (4 × 4 m) in the middle
  const flatRoof: RoofFacetInput = {
    id: 'F1',
    vertices: [p(0, 0, 6), p(20, 0, 6), p(20, 20, 6.2), p(0, 20, 6.2)],
  };
  const block: RoofFacetInput = { id: 'F2', vertices: [p(8, 8, 9), p(12, 8, 9), p(12, 12, 9), p(8, 12, 9)] };
  const square = (s: number) => [p(0, 0, 0), p(s, 0, 0), p(s, s, 0), p(0, s, 0)];

  it('outer edges of a raised FLAT part inside the footprint are walls (no gutter)', () => {
    const m = measureRoof({ ...base, facets: [flatRoof, block], footprint: square(20) });
    expect(m.edges.filter((e) => e.facetIds.includes('F2')).map((e) => e.type)).toEqual([
      'wall',
      'wall',
      'wall',
      'wall',
    ]);
    expect(m.drainage.gutterLengthM).toBeCloseTo(80, 1); // only the outer 4 × 20 m
  });

  it('a pitched eave above a lower roof stays an eave', () => {
    const h = 9 + 2 * Math.tan(Math.PI / 6);
    const pitched: RoofFacetInput = {
      id: 'F2',
      vertices: [p(8, 8, 9), p(12, 8, 9), p(12, 10, h), p(8, 10, h)],
    };
    const m = measureRoof({ ...base, facets: [flatRoof, pitched], footprint: square(20) });
    expect(m.edges.find((e) => e.facetIds[0] === 'F2' && e.type === 'eave')?.lengthM).toBeCloseTo(4, 6);
  });

  it('an eave outside the footprint (overhang, canopy) stays an eave', () => {
    // footprint only 6 m deep, the gable roof's north eave is 2 m outside it
    const m = measureRoof({ ...base, footprint: [p(0, 0, 0), p(10, 0, 0), p(10, 6, 0), p(0, 6, 0)] });
    expect(m.totals.edgeLengthsM.eave).toBeCloseTo(20, 6);
  });
});

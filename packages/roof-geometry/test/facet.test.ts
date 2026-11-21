import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  GeometryError,
  fitPlane,
  measureFacet,
  orientationOf,
  toContractFacet,
  toLocal,
  type RoofFacetInput,
} from '../src/index';
import { SHAPES, type ShapeId } from './shapes';

type ExpectedFacet = {
  id: string;
  pitchDeg: number;
  azimuthDeg: number;
  orientation: string;
  areaPlanM2: number;
  areaSlopedM2: number;
};
type Expected = {
  facetCount: number;
  totals: { areaPlanM2: number; areaSlopedM2: number };
  facets: ExpectedFacet[];
};

function expected(id: ShapeId): Expected {
  return JSON.parse(readFileSync(new URL(`./expected/${id}.json`, import.meta.url), 'utf8')) as Expected;
}

/** Angular difference in degrees, wrapping at 360. */
const angleDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

// BE-5.2 "valmis kui": 0,01 for gable and hip. We check every synthetic roof at that tolerance.
const TOL = 0.01;

describe.each(Object.keys(SHAPES) as ShapeId[])('synthetic roof %s', (id) => {
  const model = SHAPES[id]();
  const exp = expected(id);

  it('has the expected facet count', () => {
    expect(model.facets).toHaveLength(exp.facetCount);
  });

  it.each(exp.facets.map((f) => [f.id, f] as const))('facet %s matches the analytic values', (_fid, e) => {
    const facet = model.facets.find((f) => f.id === e.id)!;
    const m = measureFacet(facet);
    expect(Math.abs(m.pitchDeg - e.pitchDeg)).toBeLessThan(TOL);
    expect(angleDiff(m.azimuthDeg, e.azimuthDeg)).toBeLessThan(TOL);
    expect(m.orientation).toBe(e.orientation);
    expect(Math.abs(m.areaPlanM2 - e.areaPlanM2)).toBeLessThan(TOL);
    expect(Math.abs(m.areaSlopedM2 - e.areaSlopedM2)).toBeLessThan(TOL);
    expect(m.planeRmsM).toBeLessThan(1e-6);
  });

  it('totals match the analytic values', () => {
    const ms = model.facets.map((f) => measureFacet(f));
    const plan = ms.reduce((s, m) => s + m.areaPlanM2, 0);
    const sloped = ms.reduce((s, m) => s + m.areaSlopedM2, 0);
    expect(Math.abs(plan - exp.totals.areaPlanM2)).toBeLessThan(TOL);
    expect(Math.abs(sloped - exp.totals.areaSlopedM2)).toBeLessThan(TOL);
  });
});

describe('orientationOf', () => {
  it.each([
    [0, 'N'],
    [22.4, 'N'],
    [22.6, 'NE'],
    [90, 'E'],
    [180, 'S'],
    [247.4, 'SW'],
    [292.6, 'NW'],
    [337.6, 'N'],
    [359.9, 'N'],
  ] as const)('azimuth %s° → %s', (az, o) => {
    expect(orientationOf(az, 30)).toBe(o);
  });

  it('is FLAT below 5° regardless of azimuth', () => {
    expect(orientationOf(180, 4.99)).toBe('FLAT');
    expect(orientationOf(180, 5)).toBe('S');
  });
});

describe('measureFacet edge cases', () => {
  const O = { x: 659000, y: 6473000 };
  const sq = (z: (x: number, y: number) => number): RoofFacetInput => ({
    id: 'T',
    vertices: [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ].map(([x, y]) => ({ x: O.x + x!, y: O.y + y!, z: z(x!, y!) })),
  });

  it('gives azimuth 0 and FLAT for an exactly horizontal facet', () => {
    const m = measureFacet(sq(() => 5));
    expect(m.pitchDeg).toBe(0);
    expect(m.azimuthDeg).toBe(0);
    expect(m.orientation).toBe('FLAT');
    expect(m.areaSlopedM2).toBeCloseTo(16, 9);
  });

  it('measures a south-west facing facet (azimuth 225°)', () => {
    // z rises towards north-east → water runs to south-west
    const m = measureFacet(sq((x, y) => 3 + 0.5 * (x + y)));
    expect(m.azimuthDeg).toBeCloseTo(225, 9);
    expect(m.orientation).toBe('SW');
    expect(m.pitchDeg).toBeCloseTo(Math.atan(0.5 * Math.SQRT2) * (180 / Math.PI), 9);
  });

  it('accepts a closed ring (repeated first vertex) and clockwise order', () => {
    const f = sq((_x, y) => 3 + y * 0.5);
    const closed = { ...f, vertices: [...f.vertices, f.vertices[0]!] };
    const cw = { ...f, vertices: [...f.vertices].reverse() };
    expect(measureFacet(closed).areaPlanM2).toBeCloseTo(16, 9);
    expect(measureFacet(cw).areaPlanM2).toBeCloseTo(16, 9);
  });

  it('reports non-planar input through planeRmsM', () => {
    const m = measureFacet(sq((x, y) => (x === 4 && y === 4 ? 3.4 : 3)));
    expect(m.planeRmsM).toBeGreaterThan(0.05);
  });

  it('throws GeometryError for degenerate input', () => {
    const line: RoofFacetInput = {
      id: 'L',
      vertices: [
        { x: O.x, y: O.y, z: 3 },
        { x: O.x + 1, y: O.y + 1, z: 3 },
        { x: O.x + 2, y: O.y + 2, z: 4 },
      ],
    };
    expect(() => measureFacet(line)).toThrow(GeometryError);
    expect(() => measureFacet({ id: 'X', vertices: line.vertices.slice(0, 2) })).toThrow(GeometryError);
    expect(() => measureFacet(sq((x) => (x === 0 ? Number.NaN : 3)))).toThrow(GeometryError);
  });

  it('fitPlane is stable at EPSG:3301 magnitudes', () => {
    const pl = fitPlane(sq((x, y) => 3 + 0.25 * x - 0.75 * y).vertices);
    expect(pl.a).toBeCloseTo(0.25, 9);
    expect(pl.b).toBeCloseTo(-0.75, 9);
  });
});

describe('toContractFacet', () => {
  it('returns the contract Facet shape with WGS84 polygon and vertexHeightsM', () => {
    const f = SHAPES['gable-10x8-30']().facets[0]!;
    const c = toContractFacet(f, measureFacet(f));
    expect(Object.keys(c).sort()).toEqual(
      [
        'areaPlanM2',
        'areaSlopedM2',
        'azimuthDeg',
        'id',
        'orientation',
        'pitchDeg',
        'polygon',
        'vertexHeightsM',
      ].sort(),
    );
    const ring = c.polygon.coordinates[0]!;
    expect(ring).toHaveLength(5);
    expect(c.vertexHeightsM).toHaveLength(5);
    const first = toLocal(ring[0]!);
    expect(Math.hypot(first.x - f.vertices[0]!.x, first.y - f.vertices[0]!.y)).toBeLessThan(0.001);
    expect(c.vertexHeightsM![0]).toBe(f.vertices[0]!.z);
  });
});

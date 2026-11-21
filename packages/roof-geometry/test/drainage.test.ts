import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DRAINAGE_RULES,
  buildingHeights,
  classifyEdges,
  computeDrainage,
  computeTotals,
  measureFacet,
  toContractDrainage,
  type RoofFacetInput,
  type Vec3,
} from '../src/index';
import { EAVE_M, SHAPES, type ShapeId } from './shapes';

type ExpectedRun = { lengthM: number; closedLoop: boolean; edgeCount: number; downpipes: number };
type Expected = {
  facetCount: number;
  totals: { areaPlanM2: number; areaSlopedM2: number };
  edgeTotalsM: Record<string, number>;
  drainage: {
    gutterLengthM: number;
    gutterRuns: ExpectedRun[];
    insideCorners: number;
    outsideCorners: number;
    endCaps: number;
    outlets: number;
    downpipes: number;
    downpipeLengthM: number;
  };
};
const expected = (id: ShapeId) =>
  JSON.parse(readFileSync(new URL(`./expected/${id}.json`, import.meta.url), 'utf8')) as Expected;

const TOL = 0.01;
const runKey = (r: { lengthM: number; closedLoop: boolean; downpipes: number }, edgeCount: number) =>
  `${r.lengthM.toFixed(2)}|${r.closedLoop}|${r.downpipes}|${edgeCount}`;

describe.each(Object.keys(SHAPES) as ShapeId[])('drainage and totals of %s', (id) => {
  const model = SHAPES[id]();
  const exp = expected(id);
  const ms = model.facets.map((f) => measureFacet(f));
  const edges = classifyEdges(model.facets, {}, ms);
  const d = computeDrainage(model.facets, edges);

  it('gutter system matches the analytic values', () => {
    const e = exp.drainage;
    expect(Math.abs(d.gutterLengthM - e.gutterLengthM)).toBeLessThan(TOL);
    expect(d.gutterRuns.map((r) => runKey(r, r.edgeIds.length)).sort()).toEqual(
      e.gutterRuns.map((r) => runKey(r, r.edgeCount)).sort(),
    );
    expect(d.insideCorners).toBe(e.insideCorners);
    expect(d.outsideCorners).toBe(e.outsideCorners);
    expect(d.endCaps).toBe(e.endCaps);
    expect(d.outlets).toBe(e.outlets);
    expect(d.downpipes).toBe(e.downpipes);
    expect(Math.abs(d.downpipeLengthM - e.downpipeLengthM)).toBeLessThan(TOL);
    expect(d.eaveHeightEstimated).toBe(false);
  });

  it('every eave edge is in exactly one gutter run', () => {
    const eaveIds = edges.filter((x) => x.type === 'eave').map((x) => x.id);
    expect(d.gutterRuns.flatMap((r) => r.edgeIds).sort()).toEqual(eaveIds.sort());
  });

  it('totals match facet areas and edge lengths', () => {
    const t = computeTotals(ms, edges);
    expect(t.facetCount).toBe(exp.facetCount);
    expect(Math.abs(t.areaPlanM2 - exp.totals.areaPlanM2)).toBeLessThan(TOL);
    expect(Math.abs(t.areaSlopedM2 - exp.totals.areaSlopedM2)).toBeLessThan(TOL);
    for (const type of ['ridge', 'hip', 'valley', 'eave', 'rake', 'wall'] as const) {
      expect(Math.abs(t.edgeLengthsM[type] - (exp.edgeTotalsM[type] ?? 0))).toBeLessThan(TOL);
    }
  });

  it('building eave height is the 3 m eave of the synthetic roofs', () => {
    expect(buildingHeights(model.facets, edges).eaveHeightM).toBeCloseTo(EAVE_M, 9);
  });
});

describe('BE-5.4 acceptance values', () => {
  const drain = (id: ShapeId) => {
    const m = SHAPES[id]();
    return computeDrainage(m.facets, classifyEdges(m.facets));
  };

  it('gable-10x8-30: gutter 20 m, 2 runs, 4 end caps, 2 downpipes', () => {
    const d = drain('gable-10x8-30');
    expect(d.gutterLengthM).toBeCloseTo(20, 9);
    expect(d.gutterRuns).toHaveLength(2);
    expect(d.endCaps).toBe(4);
    expect(d.downpipes).toBe(2);
  });

  it('hip-12x8-25: 1 closed run, 4 outside corners, 0 end caps, 4 downpipes', () => {
    const d = drain('hip-12x8-25');
    expect(d.gutterRuns).toHaveLength(1);
    expect(d.gutterRuns[0]!.closedLoop).toBe(true);
    expect(d.outsideCorners).toBe(4);
    expect(d.endCaps).toBe(0);
    expect(d.downpipes).toBe(4);
  });

  it('l-shape-valley: at least 1 inside corner', () => {
    expect(drain('l-shape-valley').insideCorners).toBeGreaterThanOrEqual(1);
  });
});

describe('drainage rules', () => {
  const O = { x: 659000, y: 6473000 };
  const p = (x: number, y: number, z: number): Vec3 => ({ x: O.x + x, y: O.y + y, z });
  const shed = (len: number): RoofFacetInput => ({
    id: 'S',
    vertices: [p(0, 0, 3), p(len, 0, 3), p(len, 4, 5), p(0, 4, 5)],
  });
  const drain = (facets: RoofFacetInput[], rules = {}, known = true) =>
    computeDrainage(facets, classifyEdges(facets), rules, known);

  it.each([
    [9.99, 1],
    [10, 1],
    [10.01, 2],
    [25, 3],
  ])('a %s m run gets %s downpipe(s)', (len, pipes) => {
    expect(drain([shed(len)]).downpipes).toBe(pipes);
  });

  it('uses the rules parameter and returns it', () => {
    const d = drain([shed(25)], { maxGutterPerDownpipeM: 5 });
    expect(d.downpipes).toBe(5);
    expect(d.rules.maxGutterPerDownpipeM).toBe(5);
    expect(d.rules.defaultEaveHeightM).toBe(DEFAULT_DRAINAGE_RULES.defaultEaveHeightM);
  });

  it('without known heights uses the default eave height and flags it', () => {
    const facets = [{ ...shed(10), vertices: shed(10).vertices.map((v) => ({ ...v, z: v.z + 4 })) }];
    const measured = drain(facets);
    expect(measured.downpipeLengthM).toBeCloseTo(7, 9);
    const estimated = drain(facets, {}, false);
    expect(estimated.eaveHeightEstimated).toBe(true);
    expect(estimated.downpipeLengthM).toBeCloseTo(3, 9);
  });

  it('works when facet rings are clockwise', () => {
    const m = SHAPES['hip-12x8-25']();
    const cw = m.facets.map((f) => ({ ...f, vertices: [...f.vertices].reverse() }));
    const d = drain(cw);
    expect(d.gutterRuns).toHaveLength(1);
    expect(d.outsideCorners).toBe(4);
    expect(d.insideCorners).toBe(0);
  });

  it('a roof without eaves has an empty gutter system', () => {
    const d = computeDrainage([], []);
    expect(d.gutterRuns).toHaveLength(0);
    expect(d.downpipes).toBe(0);
    expect(d.eaveHeightEstimated).toBe(false);
  });
});

describe('toContractDrainage', () => {
  it('returns exactly the contract fields', () => {
    const m = SHAPES['l-shape-valley']();
    const c = toContractDrainage(computeDrainage(m.facets, classifyEdges(m.facets)));
    expect(Object.keys(c).sort()).toEqual(
      [
        'downpipeLengthM',
        'downpipes',
        'endCaps',
        'gutterLengthM',
        'gutterRuns',
        'insideCorners',
        'outlets',
        'outsideCorners',
        'rules',
      ].sort(),
    );
    expect(Object.keys(c.rules).sort()).toEqual(['defaultEaveHeightM', 'maxGutterPerDownpipeM']);
    expect(Object.keys(c.gutterRuns[0]!).sort()).toEqual([
      'closedLoop',
      'downpipes',
      'edgeIds',
      'id',
      'lengthM',
    ]);
  });
});

describe('downpipe count tolerance', () => {
  it('coordinate rounding just above 10 m per pipe does not add a downpipe', () => {
    const O = { x: 659000, y: 6473000 };
    const facet: RoofFacetInput = {
      id: 'S',
      vertices: [
        { x: O.x, y: O.y, z: 3 },
        { x: O.x + 20.004, y: O.y, z: 3 },
        { x: O.x + 20.004, y: O.y + 4, z: 5 },
        { x: O.x, y: O.y + 4, z: 5 },
      ],
    };
    expect(computeDrainage([facet], classifyEdges([facet])).downpipes).toBe(2);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  GeometryError,
  classifyEdges,
  openRing,
  toContractEdge,
  toLocal,
  type RoofEdge,
  type RoofFacetInput,
  type Vec3,
} from '../src/index';
import { SHAPES, type ShapeId } from './shapes';

type ExpectedEdge = { type: string; facetIds: string[]; lengthM: number };
type Expected = { edges: ExpectedEdge[]; edgeTotalsM: Record<string, number> };

const expected = (id: ShapeId) =>
  JSON.parse(readFileSync(new URL(`./expected/${id}.json`, import.meta.url), 'utf8')) as Expected;

const TOL = 0.01;
const key = (e: { type: string; facetIds: string[]; lengthM: number }) =>
  `${e.type}|${[...e.facetIds].sort().join(',')}|${e.lengthM.toFixed(2)}`;

describe.each(Object.keys(SHAPES) as ShapeId[])('edges of %s', (id) => {
  const model = SHAPES[id]();
  const exp = expected(id);
  const edges = classifyEdges(model.facets);

  it('has exactly the expected edges (type, facets, 3D length)', () => {
    expect(edges.map(key).sort()).toEqual(exp.edges.map(key).sort());
  });

  it('edge length totals per type match within 0.01 m', () => {
    const totals: Record<string, number> = {};
    for (const e of edges) totals[e.type] = (totals[e.type] ?? 0) + e.lengthM;
    expect(Object.keys(totals).sort()).toEqual(Object.keys(exp.edgeTotalsM).sort());
    for (const [t, v] of Object.entries(exp.edgeTotalsM)) expect(Math.abs(totals[t]! - v)).toBeLessThan(TOL);
  });

  it('property: every facet ring segment is covered by exactly one edge of that facet', () => {
    for (const f of model.facets) {
      const ring = openRing(f.vertices);
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!;
        const b = ring[(i + 1) % ring.length]!;
        // sample points along the segment; each must lie on exactly one edge that lists this facet
        for (const t of [0.13, 0.5, 0.87]) {
          const p = lerp(a, b, t);
          const hits = edges.filter((e) => e.facetIds.includes(f.id) && onSegment(p, e));
          expect(hits, `${f.id} segment ${i} at t=${t}`).toHaveLength(1);
        }
      }
      // and the facet's edges add up to its 3D perimeter
      const perimeter = ring.reduce((s, v, i) => s + dist(v, ring[(i + 1) % ring.length]!), 0);
      const sum = edges.filter((e) => e.facetIds.includes(f.id)).reduce((s, e) => s + e.lengthM, 0);
      expect(Math.abs(sum - perimeter)).toBeLessThan(1e-6);
    }
  });

  it('property: every edge has 1 or 2 distinct facets and a positive length', () => {
    for (const e of edges) {
      expect(e.facetIds.length === 1 || e.facetIds.length === 2).toBe(true);
      expect(new Set(e.facetIds).size).toBe(e.facetIds.length);
      expect(e.lengthM).toBeGreaterThan(0);
    }
    expect(new Set(edges.map((e) => e.id)).size).toBe(edges.length);
  });
});

describe('edge classification rules', () => {
  const O = { x: 659000, y: 6473000 };
  const p = (x: number, y: number, z: number): Vec3 => ({ x: O.x + x, y: O.y + y, z });

  it('l-shape-valley: no edge between the coplanar facets F2 and F3', () => {
    const edges = classifyEdges(SHAPES['l-shape-valley']().facets);
    expect(edges.some((e) => e.facetIds.includes('F2') && e.facetIds.includes('F3'))).toBe(false);
  });

  it('horizontal upper edge of a mono-pitch facet is a wall, lower one an eave', () => {
    const shed: RoofFacetInput = { id: 'S', vertices: [p(0, 0, 3), p(6, 0, 3), p(6, 4, 5), p(0, 4, 5)] };
    const types = classifyEdges([shed]).map((e) => e.type);
    expect(types.sort()).toEqual(['eave', 'rake', 'rake', 'wall']);
  });

  it('butterfly roof: horizontal concave join is a valley', () => {
    const a: RoofFacetInput = { id: 'A', vertices: [p(0, 0, 5), p(4, 0, 3), p(4, 6, 3), p(0, 6, 5)] };
    const b: RoofFacetInput = { id: 'B', vertices: [p(4, 0, 3), p(8, 0, 5), p(8, 6, 5), p(4, 6, 3)] };
    const shared = classifyEdges([a, b]).filter((e) => e.facetIds.length === 2);
    expect(shared).toHaveLength(1);
    expect(shared[0]!.type).toBe('valley');
  });

  it('matches shared vertices within 0.05 m but not beyond (shift across the ridge)', () => {
    const g = SHAPES['gable-10x8-30']().facets;
    const shiftY = (f: RoofFacetInput, d: number): RoofFacetInput => ({
      ...f,
      vertices: f.vertices.map((v) => ({ ...v, y: v.y + d })),
    });
    expect(classifyEdges([g[0]!, shiftY(g[1]!, 0.03)]).filter((e) => e.type === 'ridge')).toHaveLength(1);
    const apart = classifyEdges([g[0]!, shiftY(g[1]!, 0.2)]);
    expect(apart.filter((e) => e.type === 'ridge')).toHaveLength(0);
    // the two top edges are now unmatched horizontal edges above the eave → wall
    expect(apart.filter((e) => e.type === 'wall')).toHaveLength(2);
  });

  it('a partial overlap along the ridge is still a shared ridge (T-junction split)', () => {
    const g = SHAPES['gable-10x8-30']().facets;
    const shifted: RoofFacetInput = { ...g[1]!, vertices: g[1]!.vertices.map((v) => ({ ...v, x: v.x + 2 })) };
    const ridges = classifyEdges([g[0]!, shifted]).filter((e) => e.type === 'ridge');
    expect(ridges).toHaveLength(1);
    expect(ridges[0]!.lengthM).toBeCloseTo(8, 9);
  });

  it('throws for coplanar facets sharing an edge (must be merged first)', () => {
    const a: RoofFacetInput = { id: 'A', vertices: [p(0, 0, 3), p(4, 0, 3), p(4, 4, 5), p(0, 4, 5)] };
    const b: RoofFacetInput = { id: 'B', vertices: [p(4, 0, 3), p(8, 0, 3), p(8, 4, 5), p(4, 4, 5)] };
    expect(() => classifyEdges([a, b])).toThrow(GeometryError);
  });

  it('throws for a non-manifold edge shared by three facets', () => {
    const a: RoofFacetInput = { id: 'A', vertices: [p(0, 0, 3), p(4, 0, 3), p(4, 4, 5), p(0, 4, 5)] };
    const b: RoofFacetInput = { id: 'B', vertices: [p(0, 4, 5), p(4, 4, 5), p(4, 8, 3), p(0, 8, 3)] };
    const c: RoofFacetInput = { id: 'C', vertices: [p(4, 4, 5), p(0, 4, 5), p(0, 6, 9), p(4, 6, 9)] };
    expect(() => classifyEdges([a, b, c])).toThrow(GeometryError);
  });
});

describe('toContractEdge', () => {
  it('returns the contract Edge shape with a WGS84 line', () => {
    const e = classifyEdges(SHAPES['gable-10x8-30']().facets).find((x) => x.type === 'ridge')!;
    const c = toContractEdge(e);
    expect(Object.keys(c).sort()).toEqual(['facetIds', 'id', 'lengthM', 'line', 'type']);
    expect(c.line.type).toBe('LineString');
    expect(c.line.coordinates).toHaveLength(2);
    const s = toLocal(c.line.coordinates[0]!);
    expect(Math.hypot(s.x - e.start.x, s.y - e.start.y)).toBeLessThan(0.001);
    expect(c.lengthM).toBeCloseTo(10, 9);
  });
});

function dist(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
function lerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}
function onSegment(p: Vec3, e: RoofEdge): boolean {
  return Math.abs(dist(e.start, p) + dist(p, e.end) - e.lengthM) < 1e-6;
}

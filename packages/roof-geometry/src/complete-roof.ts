// Recover roof that LOD2 cut off at the ETAK wall line.
//
// The Land Board builds a building's LOD2 inside the ETAK footprint, so eaves past the
// walls and attached canopies are missing from the CityGML. This function adds them back
// from points (already cropped, heights above ground) and from official roofed-area rings.
// It does not read files. A point is accepted only when it passes every gate below.
//
// Two outcomes:
// - eave: points lie on an existing facet plane, within 2 m of an outer edge. That edge
//   moves out and the piece stays on the same facet, so panel layout can use it.
// - cover: a separate plane (or an official ring) attached to the footprint. `role: 'cover'`
//   is drawn in 3D and left out of the automatic panel layout.
//
// A concave footprint that gains no canopy stays `partialCoverage` (PARTIAL_COVERAGE).
// An eave strip does not fill a re-entrant notch.
import { fitPlane, type Plane } from './facet';
import { distanceToRing } from './measure';
import { ensureCounterClockwise, openRing, signedArea2 } from './geojson';
import type { RoofFacetInput, RoofModel, Vec2, Vec3 } from './types';

const CLASS_UNCLASSIFIED = 1;
const CLASS_BUILDING = 6;
const MIN_HEIGHT_M = 2.2;
const MAX_ABOVE_RIDGE_M = 0.4;
const PLANE_RESIDUAL_M = 0.1;
const EAVE_MAX_M = 2;
/**
 * A flat roof's edge reaches past the outline by a small overhang at most. Further out, the same plane
 * goes on as a canopy (a carport, a boat shelter): those points are left to the covers.
 */
const EAVE_MAX_FLAT_M = 0.6;
const FLAT_DEG = 5;
/** Cover outline from the points: grid cell and how far the outline may cut a corner (m). */
const COVER_CELL_M = 0.5;
const COVER_SIMPLIFY_M = 0.7;
const EAVE_MIN_SPAN_M = 2;
const EAVE_MIN_M = 0.2;
const GAP_MADAL_M = 0.6;
const GAP_TAVA_M = 1;
const COVER_MIN_AREA_M2 = 6;
const COVER_MAX_FRACTION = 0.6;
const SHARED_BOUNDARY_M = 1.5;
const MAX_STEP_DOWN_M = 4;
const MAX_STEP_UP_M = 0.4;
const NEIGHBOR_OVERLAP = 0.1;
const MAX_PITCH_DEG = 60;
const ON_EDGE_M = 0.05;
const VERTEX_KEY_M = 0.05;

/** One lidar return in the same frame as `RoofModel` vertices: EPSG:3301, z = height above ground. */
export type CompletionPoint = {
  x: number;
  y: number;
  z: number;
  /** LAS classification. Kept: 6 (building) and 1 (unclassified). */
  classification: number;
};

/** Official roofed-area outline (open ring, plan view). Its own ETAK id, not the building's. */
export type RoofedAreaInput = {
  id: string;
  ring: ReadonlyArray<Vec2>;
};

export type CompleteRoofEvidence = {
  points?: readonly CompletionPoint[];
  /** Footprints of other buildings. Points inside them are not this house. */
  neighbors?: ReadonlyArray<ReadonlyArray<Vec2>>;
  roofedAreas?: readonly RoofedAreaInput[];
  /** `madal` connects points 0.6 m apart, `tava` 1.0 m. Default `tava`. */
  flight?: 'madal' | 'tava';
};

export type CompleteRoofReport = {
  eaves: { facetId: string; extensionM: number }[];
  covers: { id: string; source: 'points' | 'polygon'; heightSource: 'plane' | 'eave' }[];
  rejected: { reason: string; pointCount: number }[];
  partialCoverage: boolean;
};

export type CompleteRoofResult = {
  model: RoofModel;
  report: CompleteRoofReport;
};

type Hit = { dist: number; edge: number; t: number; point: Vec2 };

const rad = Math.PI / 180;

function planArea(ring: ReadonlyArray<Vec2>): number {
  return Math.abs(signedArea2(ring)) / 2;
}

function pointInRing(p: Vec2, ring: ReadonlyArray<Vec2>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function isOutside(p: Vec2, ring: ReadonlyArray<Vec2>): boolean {
  return !pointInRing(p, ring) && distanceToRing(p, ring) > ON_EDGE_M;
}

function vertexKey(p: Vec2): string {
  const q = 1 / VERTEX_KEY_M;
  return `${Math.round(p.x * q)},${Math.round(p.y * q)}`;
}

function samePoint(a: Vec2, b: Vec2): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) <= VERTEX_KEY_M;
}

function ridgeZ(facets: readonly RoofFacetInput[]): number {
  let z = 0;
  for (const f of facets) for (const v of f.vertices) if (v.z > z) z = v.z;
  return z;
}

function lowestEaveZ(facets: readonly RoofFacetInput[]): number {
  let z = Infinity;
  for (const f of facets) for (const v of f.vertices) if (v.z < z) z = v.z;
  return Number.isFinite(z) ? z : 0;
}

function isConcave(ring: ReadonlyArray<Vec2>): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[(i - 1 + n) % n]!;
    const b = ring[i]!;
    const c = ring[(i + 1) % n]!;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (cross < -1e-4) return true;
  }
  return false;
}

function cloneModel(model: RoofModel): RoofModel {
  return {
    ...model,
    facets: model.facets.map((f) => ({ ...f, vertices: f.vertices.map((v) => ({ ...v })) })),
    footprint: model.footprint.map((v) => ({ ...v })),
    obstacles: model.obstacles.map((o) => ({ ...o, footprint: o.footprint.map((v) => ({ ...v })) })),
    source: { ...model.source },
    partialCoverage: false,
  };
}

function perpendicularDistance(plane: Plane, p: { x: number; y: number; z: number }): number {
  const dz = p.z - (plane.a * p.x + plane.b * p.y + plane.c);
  return Math.abs(dz) / Math.hypot(plane.a, plane.b, 1);
}

function pitchDeg(plane: Plane): number {
  return Math.atan(Math.hypot(plane.a, plane.b)) / rad;
}

function nearestOnRing(p: Vec2, ring: ReadonlyArray<Vec2>): Hit {
  let best: Hit = { dist: Infinity, edge: 0, t: 0, point: { x: p.x, y: p.y } };
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    const q = { x: a.x + t * dx, y: a.y + t * dy };
    const dist = Math.hypot(p.x - q.x, p.y - q.y);
    if (dist < best.dist) best = { dist, edge: i, t, point: q };
  }
  return best;
}

function chainLength(pts: readonly Vec2[]): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  return s;
}

/** The shorter walk along `ring` from `from` to `to`. */
function boundaryChain(ring: readonly Vec2[], from: Hit, to: Hit): Vec2[] {
  const forward = walk(ring, from, to, 1);
  const backward = walk(ring, from, to, -1);
  return chainLength(forward) <= chainLength(backward) ? forward : backward;
}

function walk(ring: readonly Vec2[], from: Hit, to: Hit, dir: 1 | -1): Vec2[] {
  const n = ring.length;
  const pts: Vec2[] = [from.point];
  if (from.edge === to.edge && (dir > 0 ? to.t >= from.t - 1e-9 : to.t <= from.t + 1e-9)) {
    pts.push(to.point);
    return pts;
  }
  let edge = from.edge;
  for (let k = 0; k < n + 1; k++) {
    if (dir > 0) {
      pts.push(ring[(edge + 1) % n]!);
      edge = (edge + 1) % n;
    } else {
      pts.push(ring[edge]!);
      edge = (edge - 1 + n) % n;
    }
    if (edge === to.edge) {
      pts.push(to.point);
      return pts;
    }
  }
  return pts;
}

function sharedBoundaryM(footprint: readonly Vec2[], other: readonly Vec2[], gap: number): number {
  let total = 0;
  for (let i = 0; i < footprint.length; i++) {
    const a = footprint[i]!;
    const b = footprint[(i + 1) % footprint.length]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length === 0) continue;
    const pieces = Math.max(1, Math.ceil(length / 0.25));
    for (let s = 0; s < pieces; s++) {
      const t = (s + 0.5) / pieces;
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      if (distanceToRing(p, other) <= gap) total += length / pieces;
    }
  }
  return total;
}

function overlapFraction(ring: readonly Vec2[], neighbors: ReadonlyArray<ReadonlyArray<Vec2>>): number {
  if (neighbors.length === 0) return 0;
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const n = 12;
  let inside = 0;
  let both = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const p = { x: x0 + ((i + 0.5) / n) * (x1 - x0), y: y0 + ((j + 0.5) / n) * (y1 - y0) };
      if (!pointInRing(p, ring)) continue;
      inside += 1;
      if (neighbors.some((nb) => pointInRing(p, nb))) both += 1;
    }
  }
  return inside === 0 ? 0 : both / inside;
}

function convexHull(points: readonly Vec2[]): Vec2[] {
  const uniq = new Map<string, Vec2>();
  for (const p of points) uniq.set(`${p.x.toFixed(4)},${p.y.toFixed(4)}`, { x: p.x, y: p.y });
  const pts = [...uniq.values()].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length < 3) return pts;
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Vec2[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0)
      lower.pop();
    lower.push(p);
  }
  const upper: Vec2[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0)
      upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

type ClusterPoint = CompletionPoint & { i: number };

function clusters(points: readonly ClusterPoint[], gap: number): ClusterPoint[][] {
  const parent = points.map((_, i) => i);
  const find = (i: number): number => {
    let x = i;
    while (parent[x] !== x) x = parent[x]!;
    let y = i;
    while (parent[y] !== y) {
      const n = parent[y]!;
      parent[y] = x;
      y = n;
    }
    return x;
  };
  const unite = (a: number, b: number) => {
    const pa = find(a);
    const pb = find(b);
    if (pa !== pb) parent[pa] = pb;
  };
  const cell = gap;
  const buckets = new Map<string, number[]>();
  const key = (x: number, y: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  points.forEach((p, i) => {
    const k = key(p.x, p.y);
    const list = buckets.get(k) ?? [];
    list.push(i);
    buckets.set(k, list);
  });
  points.forEach((p, i) => {
    const cx = Math.floor(p.x / cell);
    const cy = Math.floor(p.y / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const j of buckets.get(`${cx + dx},${cy + dy}`) ?? []) {
          if (j <= i) continue;
          const q = points[j]!;
          if (Math.hypot(p.x - q.x, p.y - q.y) <= gap) unite(i, j);
        }
      }
    }
  });
  const groups = new Map<number, ClusterPoint[]>();
  points.forEach((p, i) => {
    const r = find(i);
    const list = groups.get(r) ?? [];
    list.push(p);
    groups.set(r, list);
  });
  return [...groups.values()];
}

type OuterEdge = {
  facetIndex: number;
  i: number;
  j: number;
  a: Vec2;
  b: Vec2;
  len: number;
  nx: number;
  ny: number;
  plane: Plane;
};

function outerEdges(facets: readonly RoofFacetInput[]): OuterEdge[] {
  const all: { facetIndex: number; i: number; j: number; a: Vec3; b: Vec3 }[] = [];
  facets.forEach((f, facetIndex) => {
    for (let i = 0; i < f.vertices.length; i++) {
      const j = (i + 1) % f.vertices.length;
      all.push({ facetIndex, i, j, a: f.vertices[i]!, b: f.vertices[j]! });
    }
  });
  const edges: OuterEdge[] = [];
  for (const e of all) {
    const twins = all.filter(
      (o) =>
        o.facetIndex !== e.facetIndex &&
        ((samePoint(o.a, e.a) && samePoint(o.b, e.b)) || (samePoint(o.a, e.b) && samePoint(o.b, e.a))),
    );
    if (twins.length > 0) continue;
    const dx = e.b.x - e.a.x;
    const dy = e.b.y - e.a.y;
    const len = Math.hypot(dx, dy);
    if (len < ON_EDGE_M) continue;
    // CCW ring: interior is left, outward is right of the directed edge.
    const nx = dy / len;
    const ny = -dx / len;
    let plane: Plane;
    try {
      plane = fitPlane(facets[e.facetIndex]!.vertices);
    } catch {
      continue;
    }
    edges.push({ facetIndex: e.facetIndex, i: e.i, j: e.j, a: e.a, b: e.b, len, nx, ny, plane });
  }
  return edges;
}

function extendEaves(
  model: RoofModel,
  points: readonly CompletionPoint[],
  gap: number,
): { consumed: Set<number>; eaves: CompleteRoofReport['eaves'] } {
  const edges = outerEdges(model.facets);
  const assigned = new Map<number, number[]>();
  points.forEach((p, index) => {
    let best: { edge: number; along: number; out: number } | null = null;
    for (let edge = 0; edge < edges.length; edge++) {
      const e = edges[edge]!;
      const dx = e.b.x - e.a.x;
      const dy = e.b.y - e.a.y;
      const along = ((p.x - e.a.x) * dx + (p.y - e.a.y) * dy) / e.len;
      const slack = 0.3;
      if (along < -slack || along > e.len + slack) continue;
      const out = (p.x - e.a.x) * e.nx + (p.y - e.a.y) * e.ny;
      if (out < EAVE_MIN_M || out > EAVE_MAX_M) continue;
      if (perpendicularDistance(e.plane, p) > PLANE_RESIDUAL_M) continue;
      if (!best || out < best.out) best = { edge, along, out };
    }
    if (!best) return;
    const list = assigned.get(best.edge) ?? [];
    list.push(index);
    assigned.set(best.edge, list);
  });

  const consumed = new Set<number>();
  const shifts = new Map<string, { dx: number; dy: number }>();
  const eaves: CompleteRoofReport['eaves'] = [];
  const addShift = (p: Vec2, dx: number, dy: number) => {
    const k = vertexKey(p);
    const s = shifts.get(k) ?? { dx: 0, dy: 0 };
    s.dx += dx;
    s.dy += dy;
    shifts.set(k, s);
  };

  for (const [edge, indexes] of assigned) {
    const e = edges[edge]!;
    const samples = indexes
      .map((index) => {
        const p = points[index]!;
        const along = ((p.x - e.a.x) * (e.b.x - e.a.x) + (p.y - e.a.y) * (e.b.y - e.a.y)) / e.len;
        const out = (p.x - e.a.x) * e.nx + (p.y - e.a.y) * e.ny;
        return { index, along, out };
      })
      .sort((a, b) => a.along - b.along);
    const span = samples[samples.length - 1]!.along - samples[0]!.along;
    if (span < EAVE_MIN_SPAN_M) continue;
    let hole = 0;
    for (let i = 1; i < samples.length; i++) hole = Math.max(hole, samples[i]!.along - samples[i - 1]!.along);
    if (hole > Math.max(gap, 1) + 0.05) continue;
    const outs = samples.map((s) => s.out).sort((a, b) => a - b);
    const extension = Math.min(EAVE_MAX_M, outs[Math.round(0.8 * (outs.length - 1))]!);
    if (extension < EAVE_MIN_M) continue;
    if (pitchDeg(e.plane) < FLAT_DEG && extension > EAVE_MAX_FLAT_M) continue;
    const facet = model.facets[e.facetIndex]!;
    addShift(facet.vertices[e.i]!, e.nx * extension, e.ny * extension);
    addShift(facet.vertices[e.j]!, e.nx * extension, e.ny * extension);
    for (const s of samples) consumed.add(s.index);
    eaves.push({ facetId: facet.id, extensionM: extension });
  }

  for (const facet of model.facets) {
    let plane: Plane | null = null;
    try {
      plane = fitPlane(facet.vertices);
    } catch {
      plane = null;
    }
    for (const v of facet.vertices) {
      const s = shifts.get(vertexKey(v));
      if (!s || (s.dx === 0 && s.dy === 0)) continue;
      v.x += s.dx;
      v.y += s.dy;
      if (plane) v.z = plane.a * v.x + plane.b * v.y + plane.c;
    }
  }
  for (const v of model.footprint) {
    const s = shifts.get(vertexKey(v));
    if (!s) continue;
    v.x += s.dx;
    v.y += s.dy;
    v.z = 0;
  }
  return { consumed, eaves };
}

function roofZAt(facets: readonly RoofFacetInput[], p: Vec2): number | null {
  let best: { d: number; z: number } | null = null;
  for (const f of facets) {
    let plane: Plane;
    try {
      plane = fitPlane(f.vertices);
    } catch {
      continue;
    }
    const d = pointInRing(p, f.vertices) ? 0 : distanceToRing(p, f.vertices);
    const z = plane.a * p.x + plane.b * p.y + plane.c;
    if (!best || d < best.d) best = { d, z };
  }
  return best && best.d <= 1 ? best.z : null;
}

function acceptCover(
  model: RoofModel,
  ring: Vec2[],
  plane: Plane | null,
  fallbackZ: number,
  gap: number,
  neighbors: ReadonlyArray<ReadonlyArray<Vec2>>,
  buildingArea: number,
): { ring: Vec3[]; heightSource: 'plane' | 'eave' } | { reason: string } {
  const ccw = ensureCounterClockwise(openRing(ring));
  const area = planArea(ccw);
  if (area < COVER_MIN_AREA_M2) return { reason: 'cover-small' };
  if (buildingArea > 0 && area > buildingArea * COVER_MAX_FRACTION) return { reason: 'cover-large' };
  if (sharedBoundaryM(model.footprint, ccw, gap) < SHARED_BOUNDARY_M) return { reason: 'cover-boundary' };
  if (plane && pitchDeg(plane) > MAX_PITCH_DEG) return { reason: 'cover-pitch' };
  if (overlapFraction(ccw, neighbors) >= NEIGHBOR_OVERLAP) return { reason: 'cover-overlap' };
  const heightSource = plane ? 'plane' : 'eave';
  const zs = ccw.map((p) => (plane ? plane.a * p.x + plane.b * p.y + plane.c : fallbackZ));
  const mid = ccw.reduce((s, p) => ({ x: s.x + p.x / ccw.length, y: s.y + p.y / ccw.length }), {
    x: 0,
    y: 0,
  });
  const contact = nearestOnRing(mid, model.footprint).point;
  const roofZ = roofZAt(model.facets, contact);
  const coverZ = zs.reduce((s, z) => s + z, 0) / zs.length;
  if (roofZ !== null) {
    const step = roofZ - coverZ;
    if (step > MAX_STEP_DOWN_M || step < -MAX_STEP_UP_M) return { reason: 'cover-step' };
  }
  return { ring: ccw.map((p, i) => ({ x: p.x, y: p.y, z: zs[i]! })), heightSource };
}

/**
 * The outline of a cover from where its points are: a grid of 0.5 m cells, closed (grown by a cell and
 * shrunk back, so the gaps between laser returns fill and nothing grows), holes filled, the largest
 * piece, its outer boundary simplified. A convex hull would bridge the house's re-entrant corners and
 * take in the house itself (Pilliroo tn 11: a boat shelter in the notch came out larger than the house).
 * Cells inside the footprint are left out and the strip up to the wall (within `gap`) is filled in, so
 * the cover meets the wall without overlapping the house.
 */
export function occupancyRing(
  points: readonly Vec2[],
  footprint: readonly Vec2[],
  gap: number,
): Vec2[] | null {
  if (points.length < 3) return null;
  const c = COVER_CELL_M;
  const pad = 3;
  const x0 = Math.min(...points.map((p) => p.x)) - pad * c;
  const y0 = Math.min(...points.map((p) => p.y)) - pad * c;
  const w = Math.ceil((Math.max(...points.map((p) => p.x)) - x0) / c) + pad + 1;
  const h = Math.ceil((Math.max(...points.map((p) => p.y)) - y0) / c) + pad + 1;
  const idx = (i: number, j: number) => j * w + i;
  const inGrid = (i: number, j: number) => i >= 0 && j >= 0 && i < w && j < h;
  let occ = new Uint8Array(w * h);
  for (const p of points) occ[idx(Math.floor((p.x - x0) / c), Math.floor((p.y - y0) / c))] = 1;
  const morph = (src: Uint8Array, grow: boolean) => {
    const out = new Uint8Array(w * h);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        let any = false;
        let all = true;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const v = inGrid(i + di, j + dj) ? src[idx(i + di, j + dj)]! : 0;
            any ||= v === 1;
            all &&= v === 1;
          }
        out[idx(i, j)] = (grow ? any : all) ? 1 : 0;
      }
    return out;
  };
  occ = morph(morph(occ, true), false);
  // fill holes: whatever the outside cannot reach
  const outside = new Uint8Array(w * h);
  const stack: [number, number][] = [[0, 0]];
  outside[0] = 1;
  while (stack.length) {
    const [i, j] = stack.pop()!;
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const a = i + di;
      const b = j + dj;
      if (!inGrid(a, b) || outside[idx(a, b)] || occ[idx(a, b)]) continue;
      outside[idx(a, b)] = 1;
      stack.push([a, b]);
    }
  }
  for (let k = 0; k < w * h; k++) if (!outside[k]) occ[k] = 1;
  // the house is not the cover; the strip between the points and the wall (within `gap`) is
  const centre = (i: number, j: number) => ({ x: x0 + (i + 0.5) * c, y: y0 + (j + 0.5) * c });
  const near = new Uint8Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const p = centre(i, j);
      if (pointInRing(p, footprint)) {
        occ[idx(i, j)] = 0;
        continue;
      }
      if (occ[idx(i, j)] || distanceToRing(p, footprint) > gap) continue;
      for (let dj = -2; dj <= 2 && !near[idx(i, j)]; dj++)
        for (let di = -2; di <= 2; di++)
          if (inGrid(i + di, j + dj) && occ[idx(i + di, j + dj)]) {
            near[idx(i, j)] = 1;
            break;
          }
    }
  for (let k = 0; k < w * h; k++) if (near[k]) occ[k] = 1;
  const reach = new Uint8Array(w * h);
  const todo: [number, number][] = [[0, 0]];
  reach[0] = 1;
  while (todo.length) {
    const [i, j] = todo.pop()!;
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const a2 = i + di;
      const b2 = j + dj;
      if (!inGrid(a2, b2) || reach[idx(a2, b2)] || occ[idx(a2, b2)]) continue;
      reach[idx(a2, b2)] = 1;
      todo.push([a2, b2]);
    }
  }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      if (!reach[idx(i, j)] && !pointInRing(centre(i, j), footprint)) occ[idx(i, j)] = 1;
  // largest 4-connected piece
  const label = new Int32Array(w * h).fill(-1);
  let best = -1;
  let bestSize = 0;
  let n = 0;
  for (let k = 0; k < w * h; k++) {
    if (!occ[k] || label[k] !== -1) continue;
    const queue = [k];
    label[k] = n;
    let size = 0;
    while (queue.length) {
      const q = queue.pop()!;
      size += 1;
      const i = q % w;
      const j = (q - i) / w;
      for (const [di, dj] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const a = i + di;
        const b = j + dj;
        if (!inGrid(a, b)) continue;
        const r = idx(a, b);
        if (occ[r] && label[r] === -1) {
          label[r] = n;
          queue.push(r);
        }
      }
    }
    if (size > bestSize) {
      bestSize = size;
      best = n;
    }
    n += 1;
  }
  if (best < 0) return null;
  const inside = (i: number, j: number) => inGrid(i, j) && label[idx(i, j)] === best;
  // boundary edges, counter-clockwise around the piece: every side between a piece cell and a non-piece
  // cell, as [from corner, to corner]. A corner where two cells only touch diagonally has two edges out.
  type Edge = { a: [number, number]; b: [number, number]; used: boolean };
  const edges: Edge[] = [];
  const out = new Map<string, number[]>();
  const k2 = (i: number, j: number) => `${i},${j}`;
  const add = (a: [number, number], b: [number, number]) => {
    edges.push({ a, b, used: false });
    const key = k2(a[0], a[1]);
    out.set(key, [...(out.get(key) ?? []), edges.length - 1]);
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (!inside(i, j)) continue;
      if (!inside(i, j - 1)) add([i, j], [i + 1, j]);
      if (!inside(i + 1, j)) add([i + 1, j], [i + 1, j + 1]);
      if (!inside(i, j + 1)) add([i + 1, j + 1], [i, j + 1]);
      if (!inside(i - 1, j)) add([i, j + 1], [i, j]);
    }
  // every loop; at a two-way corner turn left (stay on the same cell); the largest loop is the outline
  const turn = (d: [number, number], e: Edge) => {
    const f = [e.b[0] - e.a[0], e.b[1] - e.a[1]];
    const cross = d[0] * f[1]! - d[1] * f[0]!;
    return cross > 0 ? 0 : cross === 0 ? 1 : 2;
  };
  let loop: Vec2[] = [];
  let loopArea = 0;
  for (let s = 0; s < edges.length; s++) {
    if (edges[s]!.used) continue;
    const pts: Vec2[] = [];
    let e = edges[s]!;
    for (let guard = 0; guard <= edges.length; guard++) {
      e.used = true;
      pts.push({ x: x0 + e.a[0] * c, y: y0 + e.a[1] * c });
      const d: [number, number] = [e.b[0] - e.a[0], e.b[1] - e.a[1]];
      const options = (out.get(k2(e.b[0], e.b[1])) ?? []).map((n) => edges[n]!).filter((o) => !o.used);
      if (options.length === 0) break;
      e = options.sort((x, y) => turn(d, x) - turn(d, y))[0]!;
    }
    const area = signedArea2(pts) / 2;
    if (area > loopArea) {
      loopArea = area;
      loop = pts;
    }
  }
  if (loop.length < 3) return null;
  const simple = simplifyRing(loop, COVER_SIMPLIFY_M);
  const ring = ensureCounterClockwise(
    simple.filter((p, i) => !samePoint(p, simple[(i + 1) % simple.length]!)),
  );
  return ring.length >= 3 ? ring : null;
}

/** Douglas–Peucker on a closed ring, split at its two farthest-apart points. */
function simplifyRing(ring: readonly Vec2[], tol: number): Vec2[] {
  const a = 0;
  let b = 0;
  let far = -1;
  for (let i = 0; i < ring.length; i++) {
    const d = Math.hypot(ring[i]!.x - ring[0]!.x, ring[i]!.y - ring[0]!.y);
    if (d > far) {
      far = d;
      b = i;
    }
  }
  const dp = (pts: Vec2[]): Vec2[] => {
    if (pts.length <= 2) return pts;
    const s = pts[0]!;
    const e = pts[pts.length - 1]!;
    const len = Math.hypot(e.x - s.x, e.y - s.y) || 1;
    let worst = 0;
    let at = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i]!;
      const d = Math.abs((e.x - s.x) * (s.y - p.y) - (s.x - p.x) * (e.y - s.y)) / len;
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (worst <= tol) return [s, e];
    const left = dp(pts.slice(0, at + 1));
    return [...left.slice(0, -1), ...dp(pts.slice(at))];
  };
  const first = ring.slice(a, b + 1);
  const second = [...ring.slice(b), ...ring.slice(0, a + 1)];
  return [...dp(first).slice(0, -1), ...dp(second).slice(0, -1)];
}

/** Older outline: the cluster's convex hull closed along the footprint. Kept for small clusters. */
function ringFromCluster(points: readonly Vec2[], footprint: readonly Vec2[], gap: number): Vec2[] | null {
  const hull = ensureCounterClockwise(convexHull(points));
  if (hull.length < 3) return null;
  let bestI = 0;
  let bestD = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i]!;
    const b = hull[(i + 1) % hull.length]!;
    const d = distanceToRing({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, footprint);
    if (d < bestD) {
      bestD = d;
      bestI = i;
    }
  }
  if (bestD > gap) return null;
  const a = nearestOnRing(hull[bestI]!, footprint);
  const b = nearestOnRing(hull[(bestI + 1) % hull.length]!, footprint);
  if (a.dist > gap || b.dist > gap) return null;
  const chain = boundaryChain(footprint, a, b);
  const far: Vec2[] = [];
  for (let k = 2; k < hull.length; k++) far.push(hull[(bestI + k) % hull.length]!);
  const ring = [...chain, ...far];
  return ring.length >= 3 ? ring : null;
}

type Seg = { a: Vec2; b: Vec2 };

function pointOnSegment(p: Vec2, a: Vec2, b: Vec2): number | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return samePoint(p, a) ? 0 : null;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  const tol = VERTEX_KEY_M / Math.sqrt(len2);
  if (t < -tol || t > 1 + tol) return null;
  const q = { x: a.x + t * dx, y: a.y + t * dy };
  if (Math.hypot(p.x - q.x, p.y - q.y) > VERTEX_KEY_M) return null;
  return Math.max(0, Math.min(1, t));
}

function explode(ring: readonly Vec2[], cuts: readonly Vec2[]): Seg[] {
  const segs: Seg[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const at: { t: number; p: Vec2 }[] = [
      { t: 0, p: a },
      { t: 1, p: b },
    ];
    for (const v of cuts) {
      const t = pointOnSegment(v, a, b);
      if (t !== null && t > 0.01 && t < 0.99) at.push({ t, p: { x: v.x, y: v.y } });
    }
    at.sort((p, q) => p.t - q.t);
    for (let k = 0; k < at.length - 1; k++) {
      const p = at[k]!.p;
      const q = at[k + 1]!.p;
      if (!samePoint(p, q)) segs.push({ a: p, b: q });
    }
  }
  return segs;
}

function strictlyInside(p: Vec2, ring: readonly Vec2[]): boolean {
  return pointInRing(p, ring) && distanceToRing(p, ring) > VERTEX_KEY_M;
}

/** Outline of the union. Shared boundary edges cancel. Returns null when the rings do not meet cleanly. */
function unionRings(foot: readonly Vec2[], cover: readonly Vec2[]): Vec2[] | null {
  const a = ensureCounterClockwise(openRing(foot));
  const b = ensureCounterClockwise(openRing(cover));
  const segs = [...explode(a, b), ...explode(b, a)];
  const groups = new Map<string, Seg[]>();
  for (const s of segs) {
    const ka = vertexKey(s.a);
    const kb = vertexKey(s.b);
    const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    const list = groups.get(key) ?? [];
    list.push(s);
    groups.set(key, list);
  }
  const kept: Seg[] = [];
  for (const list of groups.values()) {
    if (list.length !== 1) continue;
    const s = list[0]!;
    const mid = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 };
    if (strictlyInside(mid, a) || strictlyInside(mid, b)) continue;
    kept.push(s);
  }
  if (kept.length < 3) return null;
  const from = new Map<string, Seg[]>();
  for (const s of kept) {
    const list = from.get(vertexKey(s.a)) ?? [];
    list.push(s);
    from.set(vertexKey(s.a), list);
  }
  const used = new Set<Seg>();
  let current = kept[0]!;
  used.add(current);
  const ring: Vec2[] = [{ x: current.a.x, y: current.a.y }];
  for (let n = 0; n < kept.length; n++) {
    if (ring.length >= 3 && samePoint(current.b, ring[0]!)) return ensureCounterClockwise(ring);
    const nexts = (from.get(vertexKey(current.b)) ?? []).filter((s) => !used.has(s));
    if (nexts.length === 0) return null;
    current = nexts[0]!;
    used.add(current);
    ring.push({ x: current.a.x, y: current.a.y });
  }
  return null;
}

function pushRejection(rejected: CompleteRoofReport['rejected'], reason: string, pointCount: number) {
  const found = rejected.find((r) => r.reason === reason);
  if (found) found.pointCount += pointCount;
  else rejected.push({ reason, pointCount });
}

/**
 * Adds eaves and attached canopies to a LOD2 roof. Does not mutate `model`.
 * Point `z` is height above ground, same as facet vertices.
 */
export function completeRoof(model: RoofModel, evidence: CompleteRoofEvidence = {}): CompleteRoofResult {
  const gap = evidence.flight === 'madal' ? GAP_MADAL_M : GAP_TAVA_M;
  const next = cloneModel(model);
  const footprint0 = next.footprint.map((v) => ({ x: v.x, y: v.y }));
  const concave = isConcave(ensureCounterClockwise(footprint0));
  const neighbors = (evidence.neighbors ?? []).map((r) => openRing(r));
  const rejected: CompleteRoofReport['rejected'] = [];
  const ridge = ridgeZ(next.facets);
  const points = evidence.points ?? [];
  const candidates: CompletionPoint[] = [];

  for (const p of points) {
    if (p.classification !== CLASS_BUILDING && p.classification !== CLASS_UNCLASSIFIED) {
      pushRejection(rejected, 'class', 1);
      continue;
    }
    if (p.z < MIN_HEIGHT_M || p.z > ridge + MAX_ABOVE_RIDGE_M) {
      pushRejection(rejected, 'height', 1);
      continue;
    }
    if (neighbors.some((ring) => pointInRing(p, ring))) {
      pushRejection(rejected, 'neighbor', 1);
      continue;
    }
    if (!isOutside(p, footprint0)) continue;
    candidates.push(p);
  }

  const { consumed, eaves } = extendEaves(next, candidates, gap);
  const rest: ClusterPoint[] = [];
  candidates.forEach((p, i) => {
    if (!consumed.has(i)) rest.push({ ...p, i });
  });

  const covers: CompleteRoofReport['covers'] = [];
  const buildingArea = planArea(footprint0);
  let weak = false;
  let coverSeq = 1;
  const used = new Set<number>();

  const addCover = (
    ring: Vec2[],
    plane: Plane | null,
    source: 'points' | 'polygon',
    pointCount: number,
  ): boolean => {
    const accepted = acceptCover(next, ring, plane, lowestEaveZ(next.facets), gap, neighbors, buildingArea);
    if ('reason' in accepted) {
      pushRejection(rejected, accepted.reason, pointCount);
      return false;
    }
    const id = `C${coverSeq}`;
    coverSeq += 1;
    next.facets.push({ id, role: 'cover', vertices: accepted.ring });
    const united = unionRings(next.footprint, accepted.ring);
    if (united) next.footprint = united.map((p) => ({ x: p.x, y: p.y, z: 0 }));
    if (accepted.heightSource === 'eave') weak = true;
    covers.push({ id, source, heightSource: accepted.heightSource });
    return true;
  };

  for (const area of evidence.roofedAreas ?? []) {
    const ring = openRing(area.ring).map((p) => ({ x: p.x, y: p.y }));
    const inside = rest.filter((p) => pointInRing(p, ring) || distanceToRing(p, ring) <= gap);
    let plane: Plane | null = null;
    if (inside.length >= 6) {
      try {
        plane = fitPlane(inside);
      } catch {
        plane = null;
      }
    }
    if (addCover(ring, plane, 'polygon', inside.length)) {
      for (const p of inside) used.add(p.i);
    }
  }

  const free = rest.filter((p) => !used.has(p.i));
  for (const group of clusters(free, gap)) {
    const touches = group.some((p) => distanceToRing(p, next.footprint) <= gap);
    if (!touches) {
      pushRejection(rejected, 'detached', group.length);
      continue;
    }
    // the points' own outline; a hull only for a handful of points
    const ring =
      group.length >= 40
        ? occupancyRing(group, next.footprint, gap)
        : ringFromCluster(group, next.footprint, gap);
    if (!ring) {
      pushRejection(rejected, 'cover-boundary', group.length);
      continue;
    }
    let plane: Plane | null = null;
    try {
      plane = fitPlane(group);
    } catch {
      pushRejection(rejected, 'cover-plane', group.length);
      continue;
    }
    addCover(ring, plane, 'points', group.length);
  }

  if (weak && next.source.quality === 'high') next.source.quality = 'medium';
  const partialCoverage = concave && covers.length === 0;
  next.partialCoverage = partialCoverage;
  return { model: next, report: { eaves, covers, rejected, partialCoverage } };
}

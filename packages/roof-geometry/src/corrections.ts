// BE-5.9 model corrections (ADR 0003): contract measurement → RoofModel, and the correction operations
// (contract `CorrectionOp`, CC-4) applied to a RoofModel. The caller measures the result with `measureRoof`.
import type {
  CorrectionOp,
  FillNotchesOp,
  MoveVertexOp,
  OverhangOp,
  ReplaceFacetOp,
  RoofMeasurement,
} from '@roofit/contracts';
import type { RoofEdge } from './edges';
import { GeometryError, fitPlane, measureFacet, type Plane } from './facet';
import { ensureCounterClockwise, openRing } from './geojson';
import { analyzeRoof, repairRing, selfIntersects } from './measure';
import { overlapArea, overlapPieces, pointInRing, turn } from './polygon';
import { toLocal } from './projection';
import type { Position, RoofFacetInput, RoofModel, Vec2, Vec3 } from './types';

/** Tolerances of the correction operations. */
export const CORRECTION_RULES = {
  /** fillNotches: notch edges must be parallel or perpendicular to the ridge direction within this. */
  notchAxisToleranceDeg: 2,
  /** fillNotches: one filled notch must be smaller than this share of the facet's bounding rectangle. */
  maxNotchShare: 0.25,
  /** fillNotches: another facet covering more than this (plan, m²) of the notch blocks the fill. */
  notchCoveredM2: 0.05,
  /** After fillNotches: vertices closer than this (3D) to the line through their neighbours are dropped. */
  collinearToleranceM: 0.01,
  /** moveVertex: vertices of other facets this close (plan) to the old position move too… */
  sharedVertexPlanM: 0.05,
  /** …when their height is within this of the old height. */
  sharedVertexHeightM: 0.1,
  /** overhang: maximum eave / rake offset (contract `OverhangOp`). */
  maxOverhangM: 2,
  /** Validation: new plan overlap of two facets above this (m²) is an error… */
  overlapToleranceM2: 0.05,
  /** …unless one facet is at least this much above the other over the whole overlap (eave over a lower roof). */
  overlapClearanceM: 0.1,
} as const;

/** Result of one operation. `changed: false` = not applicable (e.g. no fillable notch), not an error. */
export type AppliedOp = { index: number; type: CorrectionOp['type']; changed: boolean };

/** Invalid operation input (unknown facet, bad index, value out of range). BE-9.1 → 422 `VALIDATION_FAILED`. */
export class CorrectionInputError extends Error {
  readonly code = 'VALIDATION_FAILED' as const;
  /** Path of the bad value in the request body, e.g. `ops[1].facetId`. */
  readonly field: string;
  constructor(field: string, message: string) {
    super(`${field}: ${message}`);
    this.name = 'CorrectionInputError';
    this.field = field;
  }
}

/** The operations produced invalid geometry. BE-9.1 → 422 `GEOMETRY_INVALID` with `field` and `facetId`. */
export class CorrectionGeometryError extends GeometryError {
  /** Index of the operation that (last) changed the bad facet, if known. */
  readonly opIndex: number | null;
  readonly facetId: string | null;
  /** `ops[<opIndex>]`, or null. */
  readonly field: string | null;
  constructor(message: string, opIndex: number | null, facetId: string | null) {
    super(message);
    this.name = 'CorrectionGeometryError';
    this.opIndex = opIndex;
    this.facetId = facetId;
    this.field = opIndex === null ? null : `ops[${opIndex}]`;
  }
}

export type MeasurementToModelOptions = {
  /** Absolute ground height (EH2000) for `RoofModel.groundZ`; the contract does not carry it. Default 0. */
  groundZ?: number;
};

/**
 * Rebuilds the RoofModel a contract measurement describes: facets from `polygon` + `vertexHeightsM`
 * (ring order = contract polygon order, closing position dropped), footprint, obstacles, source and the
 * quality flags taken from the warnings. `measureRoof` of the result reproduces the measurement.
 */
export function measurementToRoofModel(m: RoofMeasurement, opts: MeasurementToModelOptions = {}): RoofModel {
  const ring = (coords: Position[], z: (i: number) => number): Vec3[] =>
    openRing(coords.map((p, i) => ({ ...toLocal(p), z: z(i) })));
  const codes = new Set(m.warnings.map((w) => w.code));
  return {
    facets: m.facets.map((f) => ({
      id: f.id,
      vertices: ring(f.polygon.coordinates[0]!, (i) => f.vertexHeightsM?.[i] ?? 0),
    })),
    obstacles: m.obstacles.map((o) => ({
      id: o.id,
      type: o.type,
      footprint: ring(o.polygon.coordinates[0]!, () => 0),
      heightM: o.heightM,
    })),
    footprint: ring(m.building.footprint.coordinates[0]!, () => 0),
    groundZ: opts.groundZ ?? 0,
    source: {
      provider: m.source.provider,
      quality: m.source.quality,
      capturedAt: m.source.capturedAt ?? null,
    },
    heightsKnown: m.facets.every((f) => Array.isArray(f.vertexHeightsM)),
    obstaclesKnown: !codes.has('OBSTACLES_UNKNOWN'),
    // adapter-level repairs cannot be seen from the result; keep the flag
    repaired: codes.has('GEOMETRY_REPAIRED'),
  };
}

// ---------- helpers ----------

const RAD = Math.PI / 180;
const planeZ = (p: Plane, x: number, y: number) => p.a * x + p.b * y + p.c;
const onPlane = (p: Plane, x: number, y: number): Vec3 => ({ x, y, z: planeZ(p, x, y) });
const dist3 = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const distPlan = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

function cloneModel(model: RoofModel): RoofModel {
  return {
    ...model,
    facets: model.facets.map((f) => ({ id: f.id, vertices: f.vertices.map((v) => ({ ...v })) })),
    obstacles: model.obstacles.map((o) => ({ ...o, footprint: o.footprint.map((v) => ({ ...v })) })),
    footprint: model.footprint.map((v) => ({ ...v })),
    source: { ...model.source },
  };
}

/** 3D distance from p to segment ab and the parameter of the closest point. */
function toSegment(p: Vec3, a: Vec3, b: Vec3): { t: number; d: number } {
  const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const len2 = d.x * d.x + d.y * d.y + d.z * d.z;
  const t = len2 === 0 ? 0 : ((p.x - a.x) * d.x + (p.y - a.y) * d.y + (p.z - a.z) * d.z) / len2;
  const tc = Math.max(0, Math.min(1, t));
  return { t, d: Math.hypot(a.x + tc * d.x - p.x, a.y + tc * d.y - p.y, a.z + tc * d.z - p.z) };
}

/**
 * Drops duplicate vertices, zero-width spikes (A → B → A) and vertices within `tol` (3D) of the line
 * between their neighbours.
 */
function cleanRing(ring: Vec3[], tol: number = CORRECTION_RULES.collinearToleranceM): Vec3[] {
  let out = ring;
  for (let changed = true; changed && out.length > 3; ) {
    changed = false;
    for (let i = 0; i < out.length && !changed; i++) {
      const prev = out[(i - 1 + out.length) % out.length]!;
      const p = out[i]!;
      const next = out[(i + 1) % out.length]!;
      let drop: number[] = [];
      if (dist3(prev, p) < tol) drop = [i];
      else if (dist3(prev, next) < tol) drop = [i, (i + 1) % out.length];
      else {
        const { t, d } = toSegment(p, prev, next);
        if (t > 0 && t < 1 && d < tol) drop = [i];
      }
      if (drop.length) {
        out = out.filter((_, k) => !drop.includes(k));
        changed = true;
      }
    }
  }
  return out;
}

/** Wraps a plain GeometryError from inside an operation with the op index and facet. */
function withOp<T>(index: number, facetId: string | null, fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof GeometryError && !(e instanceof CorrectionGeometryError)) {
      const msg = facetId && !e.message.includes(facetId) ? `facet ${facetId}: ${e.message}` : e.message;
      throw new CorrectionGeometryError(msg, index, facetId);
    }
    throw e;
  }
}

function facetIndex(model: RoofModel, id: unknown, field: string): number {
  if (typeof id !== 'string' || id.length === 0) throw new CorrectionInputError(field, 'must be a facet id');
  const k = model.facets.findIndex((f) => f.id === id);
  if (k < 0) throw new CorrectionInputError(field, `unknown facet ${id}`);
  return k;
}

function finiteNumber(v: unknown, field: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
    throw new CorrectionInputError(field, `must be a number between ${min} and ${max}`);
  }
  return v;
}

function position(v: unknown, field: string): Vec2 {
  if (!Array.isArray(v) || v.length < 2 || !v.every((x) => typeof x === 'number' && Number.isFinite(x))) {
    throw new CorrectionInputError(field, 'must be a position [lon, lat]');
  }
  const [lon, lat] = v as number[];
  if (Math.abs(lon!) > 180 || Math.abs(lat!) > 90) {
    throw new CorrectionInputError(field, 'longitude or latitude out of range');
  }
  return toLocal([lon!, lat!]);
}

type OpResult = { model: RoofModel; changed: boolean; touched: string[] };

// ---------- fillNotches ----------

function fillNotches(model: RoofModel, op: FillNotchesOp, field: string): OpResult {
  const k = facetIndex(model, op.facetId, `${field}.facetId`);
  const facet = model.facets[k]!;
  const ring0 = ensureCounterClockwise(openRing(facet.vertices));
  const m = measureFacet({ id: facet.id, vertices: ring0 });
  const unchanged: OpResult = { model, changed: false, touched: [] };
  if (m.orientation === 'FLAT') return unchanged; // pitched facets only (no ridge axis)

  const { plane } = m;
  const g = Math.hypot(plane.a, plane.b);
  const u = { x: -plane.b / g, y: plane.a / g }; // ridge direction (horizontal)
  const v = { x: plane.a / g, y: plane.b / g }; // upslope in plan
  const pu = (p: Vec2) => p.x * u.x + p.y * u.y;
  const pv = (p: Vec2) => p.x * v.x + p.y * v.y;
  const us = ring0.map(pu);
  const vs = ring0.map(pv);
  const box = { u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs) };
  const boxArea = (box.u1 - box.u0) * (box.v1 - box.v0);
  const margin = 0.05;
  const inBox = (p: Vec2) =>
    pu(p) >= box.u0 - margin &&
    pu(p) <= box.u1 + margin &&
    pv(p) >= box.v0 - margin &&
    pv(p) <= box.v1 + margin;
  const tolSin = Math.sin(CORRECTION_RULES.notchAxisToleranceDeg * RAD);
  // `ridge` = parallel to the ridge direction, `slope` = perpendicular to it, null = neither
  const axisOf = (a: Vec2, b: Vec2): 'ridge' | 'slope' | null => {
    const len = distPlan(a, b);
    if (len === 0) return null;
    const s = Math.abs(((b.x - a.x) * u.y - (b.y - a.y) * u.x) / len);
    const c = Math.abs(((b.x - a.x) * u.x + (b.y - a.y) * u.y) / len);
    return s <= tolSin ? 'ridge' : c <= tolSin ? 'slope' : null;
  };
  const others = model.facets.filter((_, j) => j !== k).map((f) => openRing(f.vertices));
  const covered = (notch: Vec2[], d: Vec2) =>
    others.some((o) => pointInRing(d, o) || overlapArea(notch, o) > CORRECTION_RULES.notchCoveredM2);

  let ring = ring0;
  const rejected = new Set<string>();
  const key = (p: Vec2) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`;
  let changed = false;
  for (let iter = 0; iter < 4 * ring0.length; iter++) {
    let filled = false;
    const n = ring.length;
    for (let i = 0; i < n && !filled; i++) {
      const A = ring[(i - 1 + n) % n]!;
      const B = ring[i]!;
      const C = ring[(i + 1) % n]!;
      const t = turn(A, B, C);
      if (t >= 0 || rejected.has(key(B))) continue; // only reflex corners
      const D = onPlane(plane, A.x + C.x - B.x, A.y + C.y - B.y);
      const next = ring.map((p, j) => (j === i ? D : p));
      const ok =
        axisOf(A, B) !== null &&
        axisOf(B, C) !== null &&
        axisOf(A, B) !== axisOf(B, C) && // one edge along the ridge, the other along the slope
        inBox(D) &&
        -t < CORRECTION_RULES.maxNotchShare * boxArea && // parallelogram area = |AB × BC|
        !selfIntersects(next) &&
        !covered([A, B, C, D], D);
      if (!ok) {
        rejected.add(key(B));
        continue;
      }
      ring = cleanRing(next);
      filled = changed = true;
    }
    if (!filled) break;
  }
  if (!changed) return unchanged;
  const facets = model.facets.map((f, j) => (j === k ? { id: f.id, vertices: ring } : f));
  return { model: { ...model, facets }, changed, touched: [facet.id] };
}

// ---------- overhang ----------

/** Type of a facet ring segment: `eave` / `rake` when outer edges of that type cover it entirely, else null. */
function segmentType(a: Vec3, b: Vec3, edges: ReadonlyArray<RoofEdge>): 'eave' | 'rake' | null {
  const len = distPlan(a, b);
  const tol = 0.05;
  const cover = { eave: 0, rake: 0, other: 0 };
  for (const e of edges) {
    if (toSegment(e.start, a, b).d > tol || toSegment(e.end, a, b).d > tol) continue;
    const l = distPlan(e.start, e.end);
    if (e.facetIds.length === 1 && (e.type === 'eave' || e.type === 'rake')) cover[e.type] += l;
    else cover.other += l;
  }
  if (cover.other > tol) return null; // partly shared or wall: does not move
  if (cover.eave >= len - 2 * tol) return 'eave';
  if (cover.rake >= len - 2 * tol) return 'rake';
  return null;
}

type Moved = { facet: number; vertex: number; from: Vec3 };

/**
 * Offsets ring segments outward (plan) by `d[s]` (CCW ring → outward is the right-hand side). Corners are
 * the intersection of the neighbouring offset lines (an unmoved neighbour line is extended); parallel
 * neighbours with different offsets get a step, and very sharp corners a bevel. Heights from the plane.
 */
function offsetRing(ring: Vec3[], d: number[], plane: Plane): { ring: Vec3[]; from: (Vec3 | null)[] } {
  const n = ring.length;
  const seg = ring.map((a, s) => {
    const b = ring[(s + 1) % n]!;
    const len = distPlan(a, b);
    const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const nrm = { x: dir.y, y: -dir.x };
    return { dir, nrm, p: { x: a.x + nrm.x * d[s]!, y: a.y + nrm.y * d[s]! } };
  });
  const out: Vec3[] = [];
  const from: (Vec3 | null)[] = [];
  const push = (v: Vec3, x: number, y: number) => {
    out.push(onPlane(plane, x, y));
    from.push(v);
  };
  for (let k = 0; k < n; k++) {
    const V = ring[k]!;
    const ip = (k - 1 + n) % n;
    const dp = d[ip]!;
    const dn = d[k]!;
    if (dp === 0 && dn === 0) {
      out.push(V);
      from.push(null);
      continue;
    }
    const P = seg[ip]!;
    const N = seg[k]!;
    const den = P.dir.x * N.dir.y - P.dir.y * N.dir.x;
    const step = () => {
      push(V, V.x + P.nrm.x * dp, V.y + P.nrm.y * dp);
      push(V, V.x + N.nrm.x * dn, V.y + N.nrm.y * dn);
    };
    if (Math.abs(den) < Math.sin(1 * RAD)) {
      if (dp === dn) push(V, V.x + N.nrm.x * dn, V.y + N.nrm.y * dn);
      else step();
      continue;
    }
    // P.p + s·P.dir = N.p + t·N.dir
    const s = ((N.p.x - P.p.x) * N.dir.y - (N.p.y - P.p.y) * N.dir.x) / den;
    const x = P.p.x + s * P.dir.x;
    const y = P.p.y + s * P.dir.y;
    if (Math.hypot(x - V.x, y - V.y) > 5 * Math.max(dp, dn) + 0.01) step();
    else push(V, x, y);
  }
  // exact duplicates from a step next to an unmoved segment
  const keep = out.map((p, i) => distPlan(p, out[(i + 1) % out.length]!) > 1e-6);
  return { ring: out.filter((_, i) => keep[i]), from: from.filter((_, i) => keep[i]) };
}

function overhang(model: RoofModel, op: OverhangOp, field: string): OpResult {
  const max = CORRECTION_RULES.maxOverhangM;
  const eaveM = finiteNumber(op.eaveM, `${field}.eaveM`, 0, max);
  const rakeM = finiteNumber(op.rakeM, `${field}.rakeM`, 0, max);
  let targets: Set<number>;
  if (op.facetIds === null || op.facetIds === undefined) targets = new Set(model.facets.map((_, i) => i));
  else if (!Array.isArray(op.facetIds))
    throw new CorrectionInputError(`${field}.facetIds`, 'must be an array');
  else targets = new Set(op.facetIds.map((id, j) => facetIndex(model, id, `${field}.facetIds[${j}]`)));
  const unchanged: OpResult = { model, changed: false, touched: [] };
  if ((eaveM === 0 && rakeM === 0) || targets.size === 0) return unchanged;

  const a = analyzeRoof(model);
  const facets = model.facets.map((f) => ({ id: f.id, vertices: f.vertices }));
  const moved: Moved[] = [];
  const touched: string[] = [];
  for (const k of targets) {
    const f = model.facets[k]!;
    const ring = ensureCounterClockwise(openRing(f.vertices));
    const edges = a.edges.filter((e) => e.facetIds.includes(f.id));
    const d = ring.map((p, s) => {
      const type = segmentType(p, ring[(s + 1) % ring.length]!, edges);
      return type === 'eave' ? eaveM : type === 'rake' ? rakeM : 0;
    });
    if (d.every((x) => x === 0)) continue;
    const plane = a.measurements.find((m) => m.id === f.id)!.plane;
    const res = offsetRing(ring, d, plane);
    facets[k] = { id: f.id, vertices: res.ring };
    res.from.forEach((src, i) => {
      if (src) moved.push({ facet: k, vertex: i, from: src });
    });
    touched.push(f.id);
  }
  if (touched.length === 0) return unchanged;

  // A vertex shared by several facets (ridge or hip end) is moved in each facet separately; join the
  // copies at their mean plan position. The copies lie on the extended shared line, so the mean does too
  // and every facet's plane gives the same height there.
  const snap = 2 * Math.max(eaveM, rakeM) + 0.05;
  const planes = new Map(a.measurements.map((m) => [m.id, m.plane]));
  const done = new Set<Moved>();
  for (const mv of moved) {
    if (done.has(mv)) continue;
    const at = (x: Moved) => facets[x.facet]!.vertices[x.vertex]!;
    const group = moved.filter(
      (o) =>
        !done.has(o) &&
        distPlan(o.from, mv.from) <= CORRECTION_RULES.sharedVertexPlanM &&
        Math.abs(o.from.z - mv.from.z) <= CORRECTION_RULES.sharedVertexHeightM &&
        distPlan(at(o), at(mv)) <= snap,
    );
    for (const o of group) done.add(o);
    // only copies from different facets, one per facet
    const perFacet = new Map<number, Moved>();
    for (const o of group) if (!perFacet.has(o.facet)) perFacet.set(o.facet, o);
    if (perFacet.size < 2) continue;
    const list = [...perFacet.values()];
    const x = list.reduce((s, o) => s + at(o).x, 0) / list.length;
    const y = list.reduce((s, o) => s + at(o).y, 0) / list.length;
    for (const o of list) {
      facets[o.facet]!.vertices[o.vertex] = onPlane(planes.get(facets[o.facet]!.id)!, x, y);
    }
  }
  return { model: { ...model, facets }, changed: true, touched };
}

// ---------- moveVertex ----------

function moveVertex(model: RoofModel, op: MoveVertexOp, field: string): OpResult {
  const k = facetIndex(model, op.facetId, `${field}.facetId`);
  const ring = openRing(model.facets[k]!.vertices);
  const idx = op.vertexIndex;
  if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0 || idx >= ring.length) {
    throw new CorrectionInputError(
      `${field}.vertexIndex`,
      `must be an integer between 0 and ${ring.length - 1} for facet ${op.facetId}`,
    );
  }
  const to = position(op.to, `${field}.to`);
  const old = ring[idx]!;
  if (distPlan(old, to) < 1e-6) return { model, changed: false, touched: [] };

  const touched = new Set<string>([model.facets[k]!.id]);
  const facets = model.facets.map((f, j) => {
    if (j === k) {
      const plane = fitPlane(ring);
      return { id: f.id, vertices: ring.map((p, i) => (i === idx ? onPlane(plane, to.x, to.y) : p)) };
    }
    const vs = openRing(f.vertices);
    const shared = (p: Vec3) =>
      distPlan(p, old) <= CORRECTION_RULES.sharedVertexPlanM &&
      Math.abs(p.z - old.z) <= CORRECTION_RULES.sharedVertexHeightM;
    if (!vs.some(shared)) return f;
    const plane = fitPlane(vs);
    touched.add(f.id);
    return { id: f.id, vertices: vs.map((p) => (shared(p) ? onPlane(plane, to.x, to.y) : p)) };
  });
  return { model: { ...model, facets }, changed: true, touched: [...touched] };
}

// ---------- removeFacet / replaceFacet ----------

function removeFacet(model: RoofModel, facetId: unknown, field: string): OpResult {
  const k = facetIndex(model, facetId, `${field}.facetId`);
  return { model: { ...model, facets: model.facets.filter((_, j) => j !== k) }, changed: true, touched: [] };
}

function replaceFacet(model: RoofModel, op: ReplaceFacetOp, field: string): OpResult {
  if (typeof op.facetId !== 'string' || op.facetId.length === 0) {
    throw new CorrectionInputError(`${field}.facetId`, 'must be a facet id');
  }
  const poly = op.polygon as unknown;
  const coords =
    poly && typeof poly === 'object' && (poly as { type?: unknown }).type === 'Polygon'
      ? (poly as { coordinates?: unknown }).coordinates
      : undefined;
  if (!Array.isArray(coords) || !Array.isArray(coords[0])) {
    throw new CorrectionInputError(`${field}.polygon`, 'must be a GeoJSON Polygon');
  }
  if (coords.length > 1) throw new CorrectionInputError(`${field}.polygon`, 'facets cannot have holes');
  const outer = coords[0] as unknown[];
  if (outer.length < 4) {
    throw new CorrectionInputError(`${field}.polygon`, 'exterior ring needs at least 4 positions (closed)');
  }
  const pts = outer.map((p, i) => position(p, `${field}.polygon.coordinates[0][${i}]`));
  const first = outer[0] as number[];
  const last = outer[outer.length - 1] as number[];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    throw new CorrectionInputError(`${field}.polygon`, 'exterior ring must be closed');
  }
  const h = op.vertexHeightsM as unknown;
  if (!Array.isArray(h) || h.length !== outer.length) {
    throw new CorrectionInputError(
      `${field}.vertexHeightsM`,
      `must have ${outer.length} heights (one per ring position, closing included)`,
    );
  }
  h.forEach((z, i) => finiteNumber(z, `${field}.vertexHeightsM[${i}]`, -1000, 1000));
  const vertices = ensureCounterClockwise(pts.slice(0, -1).map((p, i) => ({ ...p, z: h[i] as number })));
  const facet: RoofFacetInput = { id: op.facetId, vertices };
  const k = model.facets.findIndex((f) => f.id === op.facetId);
  const facets = k < 0 ? [...model.facets, facet] : model.facets.map((f, j) => (j === k ? facet : f));
  return { model: { ...model, facets }, changed: true, touched: [op.facetId] };
}

// ---------- validation ----------

/** Plan overlap area of two facets where they are not clearly one above the other. */
function conflictArea(a: Vec3[], pa: Plane, b: Vec3[], pb: Plane): number {
  let area = 0;
  for (const piece of overlapPieces(a, b)) {
    const dz = piece.polygon.map((p) => planeZ(pa, p.x, p.y) - planeZ(pb, p.x, p.y));
    const clear = CORRECTION_RULES.overlapClearanceM;
    const separated = dz.every((z) => z >= clear) || dz.every((z) => z <= -clear);
    if (!separated) area += piece.areaM2;
  }
  return area;
}

function validate(base: RoofModel, model: RoofModel, touched: Map<string, number>, lastOp: number): void {
  if (model.facets.length === 0) throw new CorrectionGeometryError('roof has no facets left', lastOp, null);
  const rings = new Map<string, Vec3[]>();
  const planes = new Map<string, Plane>();
  for (const f of model.facets) {
    const op = touched.get(f.id);
    if (op === undefined) continue;
    try {
      const { ring } = repairRing(f.vertices);
      planes.set(f.id, measureFacet({ id: f.id, vertices: ring }).plane);
      rings.set(f.id, ring);
    } catch (e) {
      if (!(e instanceof GeometryError)) throw e;
      throw new CorrectionGeometryError(`facet ${f.id}: ${e.message}`, op, f.id);
    }
  }
  const ringOf = (f: RoofFacetInput) => rings.get(f.id) ?? openRing(f.vertices);
  const planeOf = (f: RoofFacetInput) => planes.get(f.id) ?? fitPlane(openRing(f.vertices));
  const baseById = new Map(base.facets.map((f) => [f.id, f]));
  for (let i = 0; i < model.facets.length; i++) {
    for (let j = i + 1; j < model.facets.length; j++) {
      const fa = model.facets[i]!;
      const fb = model.facets[j]!;
      const ta = touched.get(fa.id);
      const tb = touched.get(fb.id);
      if (ta === undefined && tb === undefined) continue;
      const area = conflictArea(ringOf(fa), planeOf(fa), ringOf(fb), planeOf(fb));
      if (area <= CORRECTION_RULES.overlapToleranceM2) continue;
      const ba = baseById.get(fa.id);
      const bb = baseById.get(fb.id);
      const before =
        ba && bb
          ? conflictArea(
              openRing(ba.vertices),
              fitPlane(openRing(ba.vertices)),
              openRing(bb.vertices),
              fitPlane(openRing(bb.vertices)),
            )
          : 0;
      if (area - before <= CORRECTION_RULES.overlapToleranceM2) continue;
      const blame = (tb ?? -1) > (ta ?? -1) ? fb.id : fa.id;
      throw new CorrectionGeometryError(
        `facet ${blame}: facets ${fa.id} and ${fb.id} overlap in plan by ${area.toFixed(2)} m²`,
        Math.max(ta ?? -1, tb ?? -1),
        blame,
      );
    }
  }
  // edge topology (non-manifold or coplanar shared edges) — the same checks measureRoof makes
  try {
    analyzeRoof(model);
  } catch (e) {
    if (!(e instanceof GeometryError)) throw e;
    const id = [...touched.keys()].find((t) =>
      new RegExp(`\\b${t.replace(/\W/g, '\\$&')}\\b`).test(e.message),
    );
    throw new CorrectionGeometryError(e.message, id === undefined ? lastOp : touched.get(id)!, id ?? null);
  }
}

// ---------- applyCorrections ----------

/**
 * Applies correction operations in order (ADR 0003, contract `CorrectionOp`) and validates the result.
 * Input errors throw `CorrectionInputError`; invalid resulting geometry throws `CorrectionGeometryError`
 * (a `GeometryError`). The input model is not modified. Measure the result with `measureRoof`.
 *
 * `moveVertex.vertexIndex` is the index in the facet's current ring. `measurementToRoofModel` keeps the
 * contract polygon order, so for an untouched facet it is the index in `polygon.coordinates[0]`.
 * Shape-changing operations keep rings counter-clockwise, like the contract output.
 */
export function applyCorrections(
  model: RoofModel,
  ops: ReadonlyArray<CorrectionOp>,
): { model: RoofModel; applied: AppliedOp[] } {
  if (!Array.isArray(ops)) throw new CorrectionInputError('ops', 'must be an array');
  const base = cloneModel(model);
  let current = cloneModel(model);
  const touched = new Map<string, number>();
  const applied: AppliedOp[] = [];
  ops.forEach((op: CorrectionOp, index) => {
    const field = `ops[${index}]`;
    if (!op || typeof op !== 'object') throw new CorrectionInputError(field, 'must be an object');
    const facetId = 'facetId' in op && typeof op.facetId === 'string' ? op.facetId : null;
    const res = withOp(index, facetId, (): OpResult => {
      switch (op.type) {
        case 'fillNotches':
          return fillNotches(current, op, field);
        case 'overhang':
          return overhang(current, op, field);
        case 'moveVertex':
          return moveVertex(current, op, field);
        case 'removeFacet':
          return removeFacet(current, op.facetId, field);
        case 'replaceFacet':
          return replaceFacet(current, op, field);
        default:
          throw new CorrectionInputError(
            `${field}.type`,
            `unknown operation ${String((op as { type?: unknown }).type)}`,
          );
      }
    });
    current = res.model;
    for (const id of res.touched) touched.set(id, index);
    if (op.type === 'removeFacet') touched.delete(op.facetId);
    applied.push({ index, type: op.type, changed: res.changed });
  });
  const last = ops.length - 1;
  if (last >= 0) withOp(last, null, () => validate(base, current, touched, last));
  return { model: current, applied };
}

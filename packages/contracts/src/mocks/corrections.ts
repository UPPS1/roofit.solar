// Mock engine for `correctMeasurement` (CC-4, ADR 0003). NOT the real algorithm, which is BE-5.9 in
// @roofit/roof-geometry: here the corrected facets get their geometry, pitch and areas recomputed
// approximately, while edges and drainage stay from the base version. The handler swaps in an exact,
// pre-computed fixture when one exists (Pilliroo NW `fillNotches`, measurements/pilliroo-11-corrected.json).
import type { CorrectionOp, Facet, RoofMeasurement } from '../generated/aliases';
import { pointInPolygon, polygon, toLocal } from '../fixture-engine/geo';

const RAD = Math.PI / 180;
const COMPASS: Facet['orientation'][] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
/** Same-vertex tolerance in plan, metres. */
const SNAP_M = 0.05;

/** Invalid input (422). `field` is the JSON path in the request, e.g. `ops[1].facetId`. */
export class CorrectionError extends Error {
  constructor(
    readonly field: string,
    message: string,
    readonly code: 'VALIDATION_FAILED' | 'GEOMETRY_INVALID' = 'VALIDATION_FAILED',
  ) {
    super(message);
  }
}

type P3 = [number, number, number];
type Plane = { a: number; b: number; c: number };
interface Work {
  id: string;
  ring: P3[];
  dirty: boolean;
  original?: Facet;
}

const area2 = (r: readonly P3[]) =>
  r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length]![1] - r[(i + 1) % r.length]![0] * p[1], 0);
const ccw = (r: P3[]): P3[] => (area2(r) < 0 ? [...r].reverse() : r);
const zAt = (pl: Plane, x: number, y: number) => pl.a * x + pl.b * y + pl.c;

function fitPlane(r: readonly P3[]): Plane {
  const n = r.length;
  const [mx, my, mz] = [0, 1, 2].map((k) => r.reduce((s, p) => s + p[k]!, 0) / n) as P3;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  let sxz = 0;
  let syz = 0;
  for (const [x, y, z] of r) {
    sxx += (x - mx) ** 2;
    sxy += (x - mx) * (y - my);
    syy += (y - my) ** 2;
    sxz += (x - mx) * (z - mz);
    syz += (y - my) * (z - mz);
  }
  const det = sxx * syy - sxy * sxy;
  if (!(Math.abs(det) > 1e-9)) return { a: 0, b: 0, c: mz };
  const a = (sxz * syy - syz * sxy) / det;
  const b = (syz * sxx - sxz * sxy) / det;
  return { a, b, c: mz - a * mx - b * my };
}

function ringOf(f: Facet, eaveZ: number): P3[] {
  const xy = f.polygon.coordinates[0]!.slice(0, -1).map(toLocal);
  let zs = f.vertexHeightsM?.slice(0, -1);
  if (!zs || zs.length !== xy.length) {
    // no heights: plane from pitch and azimuth, lowest vertex at the eave height
    const n = [Math.sin(f.azimuthDeg * RAD), Math.cos(f.azimuthDeg * RAD)];
    const drop = xy.map((p) => -(p[0] * n[0]! + p[1] * n[1]!) * Math.tan(f.pitchDeg * RAD));
    const low = Math.min(...drop);
    zs = drop.map((d) => d - low + eaveZ);
  }
  return ccw(xy.map((p, i) => [p[0], p[1], zs![i]!]));
}

function toFacet(w: Work): Facet {
  const pl = fitPlane(w.ring);
  const slope = Math.hypot(pl.a, pl.b);
  const pitchDeg = Math.atan(slope) / RAD;
  const azimuthDeg = slope === 0 ? 0 : (Math.atan2(-pl.a, -pl.b) / RAD + 360) % 360;
  const areaPlanM2 = Math.abs(area2(w.ring)) / 2;
  const heights = w.ring.map((p) => p[2]);
  return {
    id: w.id,
    polygon: polygon(w.ring),
    pitchDeg,
    azimuthDeg,
    orientation: pitchDeg < 5 ? 'FLAT' : COMPASS[Math.round(azimuthDeg / 45) % 8]!,
    areaPlanM2,
    areaSlopedM2: areaPlanM2 / Math.cos(pitchDeg * RAD),
    vertexHeightsM: [...heights, heights[0]!],
  };
}

function dropCollinear(r: P3[], tol = 0.01): P3[] {
  let out = r;
  for (let changed = true; changed && out.length > 3; ) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i - 1 + out.length) % out.length]!;
      const p = out[i]!;
      const b = out[(i + 1) % out.length]!;
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const len2 = d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2;
      if (len2 === 0) continue;
      const t = ((p[0] - a[0]) * d[0]! + (p[1] - a[1]) * d[1]! + (p[2] - a[2]) * d[2]!) / len2;
      const off = Math.hypot(a[0] + t * d[0]! - p[0], a[1] + t * d[1]! - p[1], a[2] + t * d[2]! - p[2]);
      if (t > 0 && t < 1 && off < tol) {
        out = out.filter((_, k) => k !== i);
        changed = true;
        break;
      }
    }
  }
  return out;
}

function selfIntersects(r: readonly P3[]): boolean {
  const o = (p: P3, q: P3, s: P3) => (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]);
  const n = r.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [a, b, c, d] = [r[i]!, r[(i + 1) % n]!, r[j]!, r[(j + 1) % n]!];
      if (o(c, d, a) * o(c, d, b) < 0 && o(a, b, c) * o(a, b, d) < 0) return true;
    }
  return false;
}

/** Edge type under a facet segment (from the base edges), or null. */
function segmentType(m: RoofMeasurement, facetId: string, a: P3, b: P3): string | null {
  const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  for (const e of m.edges) {
    if (!e.facetIds.includes(facetId)) continue;
    const [p, q] = e.line.coordinates.map(toLocal) as [[number, number], [number, number]];
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) continue;
    const t = ((mid[0] - p[0]) * dx + (mid[1] - p[1]) * dy) / len2;
    const off = Math.hypot(p[0] + t * dx - mid[0], p[1] + t * dy - mid[1]);
    if (t >= 0 && t <= 1 && off < SNAP_M) return e.type;
  }
  return null;
}

/** Moves each segment outward (plan) by its own distance and intersects neighbouring offset lines. */
function offsetRing(r: P3[], dist: number[], pl: Plane): P3[] {
  const n = r.length;
  const line = (i: number) => {
    const a = r[i]!;
    const b = r[(i + 1) % n]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = (b[1] - a[1]) / len; // outward normal of a counter-clockwise ring
    const ny = -(b[0] - a[0]) / len;
    return { p: [a[0] + nx * dist[i]!, a[1] + ny * dist[i]!], d: [b[0] - a[0], b[1] - a[1]] };
  };
  return r.map((v, i) => {
    const l1 = line((i - 1 + n) % n);
    const l2 = line(i);
    const cross = l1.d[0]! * l2.d[1]! - l1.d[1]! * l2.d[0]!;
    if (Math.abs(cross) < 1e-9) return [l2.p[0]!, l2.p[1]!, zAt(pl, l2.p[0]!, l2.p[1]!)];
    const t = ((l2.p[0]! - l1.p[0]!) * l2.d[1]! - (l2.p[1]! - l1.p[1]!) * l2.d[0]!) / cross;
    const x = l1.p[0]! + t * l1.d[0]!;
    const y = l1.p[1]! + t * l1.d[1]!;
    return dist[(i - 1 + n) % n] === 0 && dist[i] === 0 ? v : [x, y, zAt(pl, x, y)];
  });
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown, lo: number, hi: number) => typeof v === 'number' && v >= lo && v <= hi;

/** Applies the operations in order. Throws `CorrectionError` for invalid input (→ 422). */
export function applyMockCorrections(base: RoofMeasurement, ops: unknown[]): RoofMeasurement {
  const eaveZ = base.building.eaveHeightM ?? 3;
  const work = new Map<string, Work>(
    base.facets.map((f) => [f.id, { id: f.id, ring: ringOf(f, eaveZ), dirty: false, original: f }]),
  );
  const removed = new Set<string>();
  const facetOf = (i: number, id: unknown): Work => {
    const w = isStr(id) ? work.get(id) : undefined;
    if (!w) throw new CorrectionError(`ops[${i}].facetId`, `Tundmatu tahk: ${String(id)}`);
    return w;
  };

  ops.forEach((raw, i) => {
    const op = raw as Partial<CorrectionOp> & Record<string, unknown>;
    switch (op?.type) {
      case 'fillNotches': {
        const w = facetOf(i, op.facetId);
        const pl = fitPlane(w.ring);
        const n = w.ring.length;
        const others = [...work.values()].filter((o) => o !== w);
        const ring = w.ring.map((b, k): P3 => {
          const a = w.ring[(k - 1 + n) % n]!;
          const c = w.ring[(k + 1) % n]!;
          const turn = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
          if (turn >= 0) return b;
          const d: [number, number] = [a[0] + c[0] - b[0], a[1] + c[1] - b[1]];
          // another facet already covers the notch (e.g. an L-shaped roof): not a notch to fill
          if (
            others.some((o) =>
              pointInPolygon(
                d,
                o.ring.map((p) => [p[0], p[1]] as const),
              ),
            )
          )
            return b;
          return [d[0], d[1], zAt(pl, d[0], d[1])];
        });
        if (ring.some((p, k) => p !== w.ring[k]))
          Object.assign(w, { ring: dropCollinear(ring), dirty: true });
        break;
      }
      case 'overhang': {
        if (!isNum(op.eaveM, 0, 2)) throw new CorrectionError(`ops[${i}].eaveM`, 'eaveM peab olema 0–2 m');
        if (!isNum(op.rakeM, 0, 2)) throw new CorrectionError(`ops[${i}].rakeM`, 'rakeM peab olema 0–2 m');
        const ids = op.facetIds ?? null;
        if (ids !== null && !Array.isArray(ids))
          throw new CorrectionError(`ops[${i}].facetIds`, 'facetIds peab olema massiiv või null');
        const targets = ids === null ? [...work.values()] : ids.map((id) => facetOf(i, id));
        for (const w of targets) {
          const n = w.ring.length;
          const dist = w.ring.map((a, k) => {
            const type = segmentType(base, w.id, a, w.ring[(k + 1) % n]!);
            return type === 'eave' ? op.eaveM! : type === 'rake' ? op.rakeM! : 0;
          });
          if (dist.some((d) => d > 0))
            Object.assign(w, { ring: offsetRing(w.ring, dist, fitPlane(w.ring)), dirty: true });
        }
        break;
      }
      case 'moveVertex': {
        const w = facetOf(i, op.facetId);
        const k = op.vertexIndex;
        if (typeof k !== 'number' || !Number.isInteger(k) || k < 0 || k >= w.ring.length)
          throw new CorrectionError(`ops[${i}].vertexIndex`, `Tipu indeks peab olema 0–${w.ring.length - 1}`);
        const to = op.to;
        if (!Array.isArray(to) || to.length !== 2 || !to.every((v) => Number.isFinite(v)))
          throw new CorrectionError(`ops[${i}].to`, 'to peab olema [lon, lat]');
        // the index is in the facet's polygon order as the client sees it
        const shown = w.original ? w.original.polygon.coordinates[0]!.slice(0, -1).map(toLocal) : w.ring;
        const old = shown[k] ?? w.ring[k]!;
        const [x, y] = toLocal(to);
        for (const o of work.values()) {
          const pl = fitPlane(o.ring);
          let hit = false;
          const ring = o.ring.map((p): P3 => {
            if (Math.hypot(p[0] - old[0]!, p[1] - old[1]!) >= SNAP_M) return p;
            hit = true;
            return [x, y, zAt(pl, x, y)];
          });
          if (hit) Object.assign(o, { ring, dirty: true });
        }
        break;
      }
      case 'removeFacet': {
        const w = facetOf(i, op.facetId);
        work.delete(w.id);
        removed.add(w.id);
        break;
      }
      case 'replaceFacet': {
        if (!isStr(op.facetId)) throw new CorrectionError(`ops[${i}].facetId`, 'facetId on kohustuslik');
        const coords = op.polygon?.coordinates?.[0];
        if (!Array.isArray(coords) || coords.length < 4)
          throw new CorrectionError(`ops[${i}].polygon`, 'Polügoonis peab olema vähemalt 3 tippu');
        const hs = op.vertexHeightsM;
        if (!Array.isArray(hs) || hs.length !== coords.length)
          throw new CorrectionError(`ops[${i}].vertexHeightsM`, 'Kõrgusi peab olema sama palju kui tippe');
        const ring = ccw(coords.slice(0, -1).map((p, k): P3 => [...toLocal(p), hs[k]!]));
        work.set(op.facetId, { id: op.facetId, ring, dirty: true });
        removed.delete(op.facetId);
        break;
      }
      default:
        throw new CorrectionError(`ops[${i}].type`, `Tundmatu operatsioon: ${String(op?.type)}`);
    }
  });

  for (const w of work.values()) {
    if (!w.dirty) continue;
    if (w.ring.length < 3 || selfIntersects(w.ring) || Math.abs(area2(w.ring)) / 2 < 0.1)
      throw new CorrectionError('ops', `Tahk ${w.id} ei ole pärast parandust mõõdetav`, 'GEOMETRY_INVALID');
  }

  const facets = [...work.values()].map((w) => (w.dirty || !w.original ? toFacet(w) : w.original));
  const sum = (k: 'areaPlanM2' | 'areaSlopedM2') => facets.reduce((s, f) => s + f[k], 0);
  return {
    ...structuredClone(base),
    facets,
    edges: base.edges
      .map((e) => ({ ...e, facetIds: e.facetIds.filter((id) => !removed.has(id)) }))
      .filter((e) => e.facetIds.length > 0),
    totals: {
      ...base.totals,
      facetCount: facets.length,
      areaPlanM2: sum('areaPlanM2'),
      areaSlopedM2: sum('areaSlopedM2'),
    },
  };
}

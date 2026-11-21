// Plan-view polygon helpers for the corrections (BE-5.9): triangulation and overlap of simple polygons.
import { ensureCounterClockwise, openRing, signedArea2 } from './geojson';
import type { Vec2 } from './types';

/** Plan turn at b: > 0 = left turn (convex corner of a counter-clockwise ring), < 0 = right turn. */
export const turn = (a: Vec2, b: Vec2, c: Vec2) => (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);

/** Even-odd point-in-polygon test in plan view (boundary points are undefined). */
export function pointInRing(p: Vec2, ring: ReadonlyArray<Vec2>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Plan area of a ring, m². */
export const ringArea = (ring: ReadonlyArray<Vec2>) => Math.abs(signedArea2(ring)) / 2;

/**
 * Ear-clipping triangulation of a simple polygon (plan view). Collinear vertices are skipped; a degenerate
 * (self-touching) ring still returns triangles that cover it approximately.
 */
export function triangulate<T extends Vec2>(ring: ReadonlyArray<T>): [T, T, T][] {
  const pts = ensureCounterClockwise(openRing(ring));
  if (pts.length < 3) return [];
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const size2 = (Math.max(...xs) - Math.min(...xs)) ** 2 + (Math.max(...ys) - Math.min(...ys)) ** 2;
  const eps = 1e-12 * Math.max(size2, 1e-6);
  const strictlyInside = (p: Vec2, a: Vec2, b: Vec2, c: Vec2) =>
    turn(a, b, p) > eps && turn(b, c, p) > eps && turn(c, a, p) > eps;
  const idx = pts.map((_, i) => i);
  const tris: [T, T, T][] = [];
  while (idx.length > 3) {
    const n = idx.length;
    let clipped = false;
    let best = -1;
    let bestTurn = -Infinity;
    for (let k = 0; k < n; k++) {
      const a = pts[idx[(k - 1 + n) % n]!]!;
      const b = pts[idx[k]!]!;
      const c = pts[idx[(k + 1) % n]!]!;
      const t = turn(a, b, c);
      if (Math.abs(t) <= eps) {
        idx.splice(k, 1); // collinear or spike: no area
        clipped = true;
        break;
      }
      if (t > bestTurn) {
        bestTurn = t;
        best = k;
      }
      if (t < 0) continue;
      if (idx.some((j) => pts[j] !== a && pts[j] !== b && pts[j] !== c && strictlyInside(pts[j]!, a, b, c)))
        continue;
      tris.push([a, b, c]);
      idx.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) {
      // no clean ear (invalid ring): clip the most convex corner so the loop always ends
      const k = best;
      tris.push([pts[idx[(k - 1 + n) % n]!]!, pts[idx[k]!]!, pts[idx[(k + 1) % n]!]!]);
      idx.splice(k, 1);
    }
  }
  if (idx.length === 3) {
    const [a, b, c] = idx.map((i) => pts[i]!) as [T, T, T];
    if (Math.abs(turn(a, b, c)) > eps) tris.push([a, b, c]);
  }
  return tris;
}

/** Sutherland–Hodgman: part of convex `subject` inside convex `clip` (both counter-clockwise). */
export function clipConvex(subject: ReadonlyArray<Vec2>, clip: ReadonlyArray<Vec2>): Vec2[] {
  let out: Vec2[] = [...subject];
  for (let i = 0; i < clip.length && out.length > 0; i++) {
    const a = clip[i]!;
    const b = clip[(i + 1) % clip.length]!;
    const side = (p: Vec2) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j]!;
      const q = input[(j + 1) % input.length]!;
      const sp = side(p);
      const sq = side(q);
      if (sp >= 0) out.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        out.push({ x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) });
      }
    }
  }
  return out;
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const boxOf = (pts: ReadonlyArray<Vec2>): Box => ({
  x0: Math.min(...pts.map((p) => p.x)),
  y0: Math.min(...pts.map((p) => p.y)),
  x1: Math.max(...pts.map((p) => p.x)),
  y1: Math.max(...pts.map((p) => p.y)),
});
const boxesMeet = (a: Box, b: Box) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;

/** Convex pieces of the plan-view intersection of two simple polygons (pieces under `minAreaM2` dropped). */
export function overlapPieces(
  a: ReadonlyArray<Vec2>,
  b: ReadonlyArray<Vec2>,
  minAreaM2 = 1e-6,
): { polygon: Vec2[]; areaM2: number }[] {
  if (!boxesMeet(boxOf(a), boxOf(b))) return [];
  const tb = triangulate(b).map((t) => ({ t, box: boxOf(t) }));
  const out: { polygon: Vec2[]; areaM2: number }[] = [];
  for (const ta of triangulate(a)) {
    const boxA = boxOf(ta);
    for (const { t, box } of tb) {
      if (!boxesMeet(boxA, box)) continue;
      const polygon = clipConvex(ta, t);
      if (polygon.length < 3) continue;
      const areaM2 = ringArea(polygon);
      if (areaM2 > minAreaM2) out.push({ polygon, areaM2 });
    }
  }
  return out;
}

/** Plan-view intersection area of two simple polygons, m². */
export const overlapArea = (a: ReadonlyArray<Vec2>, b: ReadonlyArray<Vec2>) =>
  overlapPieces(a, b).reduce((s, p) => s + p.areaM2, 0);

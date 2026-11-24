// Refines an oblique camera pose until the LOD2 roof edges lie on edges in the photo (roadmap A2).
//
// Fotoladu's ground corners put the house a few metres off. The photo shows the roof's outline,
// ridge and hips as strong brightness edges, so: find the edges (Sobel, the strongest share), turn
// them into a distance map (exact Euclidean distance transform), and move the pose until the
// projected roof edges cost least: the mean distance to the nearest photo edge, truncated so that
// edges the photo does not show (shadow, trees, texture) do not dominate.
//
// Coarse to fine: a grid search of the camera position on the ground first (the offset is mostly a
// shift), then Nelder–Mead over rotation, position and focal length on finer maps.
import { perturb, projectPoint, type CameraPose, type PoseDelta } from './oblique-pose';
import type { Vec2, Vec3 } from './types';

export type GrayImage = { width: number; height: number; data: Uint8Array | Uint8ClampedArray };

/** Which part of the full frame the image shows: image pixel = (frame pixel − origin) · scale. */
export type ImageView = { originX: number; originY: number; scale: number };

export type Segment3 = [Vec3, Vec3];

/** Edges of facets that face the camera: the outline, ridges and hips it can see. */
export function visibleRoofSegments(facets: readonly (readonly Vec3[])[], pose: CameraPose): Segment3[] {
  const out: Segment3[] = [];
  const seen = new Set<string>();
  const key = (p: Vec3) => `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`;
  for (const ring of facets) {
    if (ring.length < 3) continue;
    // Newell normal, pointing up for a roof facet
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      nx += (a.y - b.y) * (a.z + b.z);
      ny += (a.z - b.z) * (a.x + b.x);
      nz += (a.x - b.x) * (a.y + b.y);
    }
    if (nz < 0) [nx, ny, nz] = [-nx, -ny, -nz];
    const c = ring.reduce(
      (s, p) => ({ x: s.x + p.x / ring.length, y: s.y + p.y / ring.length, z: s.z + p.z / ring.length }),
      { x: 0, y: 0, z: 0 },
    );
    const toCam = { x: pose.center.x - c.x, y: pose.center.y - c.y, z: pose.center.z - c.z };
    if (nx * toCam.x + ny * toCam.y + nz * toCam.z <= 0) continue;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      const k = [key(a), key(b)].sort().join('|');
      if (seen.has(k)) continue;
      seen.add(k);
      out.push([a, b]);
    }
  }
  return out;
}

/** Box-filter downscale by an integer factor. */
export function downscale(img: GrayImage, factor: number): GrayImage {
  if (factor <= 1) return img;
  const width = Math.max(1, Math.floor(img.width / factor));
  const height = Math.max(1, Math.floor(img.height / factor));
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let s = 0;
      for (let dy = 0; dy < factor; dy++)
        for (let dx = 0; dx < factor; dx++) s += img.data[(y * factor + dy) * img.width + x * factor + dx]!;
      data[y * width + x] = Math.round(s / (factor * factor));
    }
  return { width, height, data };
}

/** 1D squared Euclidean distance transform (Felzenszwalb & Huttenlocher). */
function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    while (s <= z[k]!) {
      k--;
      s = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    d[q] = (q - v[k]!) * (q - v[k]!) + f[v[k]!]!;
  }
}

/**
 * Distance maps per edge direction. `maps[b]` holds the distance to the nearest edge whose normal
 * (the brightness gradient) lies in direction bin b of ORIENTATION_BINS over 180°, or in a
 * neighbouring bin: a roof edge then only matches photo edges that run the same way, not the
 * texture of a tree or a car.
 */
export type DistanceMap = { width: number; height: number; maps: Float32Array[] };

export const ORIENTATION_BINS = 8;

export const binOf = (angle: number) => {
  const a = ((angle % Math.PI) + Math.PI) % Math.PI;
  return Math.floor((a / Math.PI) * ORIENTATION_BINS) % ORIENTATION_BINS;
};

function distanceTransform(edges: Uint8Array, w: number, h: number): Float32Array {
  const big = 1e12;
  const grid = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) grid[i] = edges[i] ? 0 : big;
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x]!;
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y]!;
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x]!;
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) grid[y * w + x] = d[x]!;
  }
  const dist = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) dist[i] = Math.sqrt(grid[i]!);
  return dist;
}

/**
 * Edges: Sobel magnitude, the strongest `edgeShare` of the pixels, but never weaker than a quarter
 * of the strongest edges (so a calm surface's noise does not count). Then one distance map per
 * direction.
 */
export function edgeDistanceMap(img: GrayImage, edgeShare = 0.08): DistanceMap {
  const { width: w, height: h, data } = img;
  const mag = new Float32Array(w * h);
  const ang = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const p = (dx: number, dy: number) => data[(y + dy) * w + x + dx]!;
      const gx = p(1, -1) + 2 * p(1, 0) + p(1, 1) - p(-1, -1) - 2 * p(-1, 0) - p(-1, 1);
      const gy = p(-1, 1) + 2 * p(0, 1) + p(1, 1) - p(-1, -1) - 2 * p(0, -1) - p(1, -1);
      mag[y * w + x] = Math.hypot(gx, gy);
      ang[y * w + x] = Math.atan2(gy, gx);
    }
  const sorted = Float32Array.from(mag).sort();
  const strong = sorted[Math.floor(0.999 * (sorted.length - 1))]!;
  const threshold = Math.max(1, sorted[Math.floor((1 - edgeShare) * (sorted.length - 1))]!, 0.25 * strong);
  const masks = Array.from({ length: ORIENTATION_BINS }, () => new Uint8Array(w * h));
  for (let i = 0; i < w * h; i++) {
    if (mag[i]! < threshold) continue;
    const b = binOf(ang[i]!);
    for (const k of [b - 1, b, b + 1]) masks[(k + ORIENTATION_BINS) % ORIENTATION_BINS]![i] = 1;
  }
  return { width: w, height: h, maps: masks.map((m) => distanceTransform(m, w, h)) };
}

/** Projected segments in map pixels. */
function projectSegments(pose: CameraPose, segments: readonly Segment3[], view: ImageView): [Vec2, Vec2][] {
  const out: [Vec2, Vec2][] = [];
  const toMap = (p: Vec2): Vec2 => ({
    x: (p.x - view.originX) * view.scale,
    y: (p.y - view.originY) * view.scale,
  });
  for (const [a, b] of segments) {
    const pa = projectPoint(pose, a);
    const pb = projectPoint(pose, b);
    if (pa && pb) out.push([toMap(pa), toMap(pb)]);
  }
  return out;
}

/**
 * Mean distance (map pixels) from points along the projected segments to the nearest photo edge,
 * each truncated at `truncPx`; points outside the map count as `truncPx`.
 */
export function edgeCost(
  map: DistanceMap,
  pose: CameraPose,
  segments: readonly Segment3[],
  view: ImageView,
  truncPx: number,
  stepPx = 2,
): number {
  let sum = 0;
  let count = 0;
  for (const [a, b] of projectSegments(pose, segments, view)) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(2, Math.ceil(len / stepPx));
    // the segment's normal picks the map of edges that run the same way
    const dist = map.maps[binOf(Math.atan2(b.x - a.x, -(b.y - a.y)))]!;
    for (let i = 0; i <= n; i++) {
      const x = Math.round(a.x + ((b.x - a.x) * i) / n);
      const y = Math.round(a.y + ((b.y - a.y) * i) / n);
      const d = x >= 0 && y >= 0 && x < map.width && y < map.height ? dist[y * map.width + x]! : truncPx;
      sum += Math.min(d, truncPx);
      count++;
    }
  }
  return count === 0 ? truncPx : sum / count;
}

/** Nelder–Mead minimisation. */
export function nelderMead(
  f: (p: number[]) => number,
  start: number[],
  steps: number[],
  opts: { iterations?: number; tolerance?: number } = {},
): { point: number[]; value: number } {
  const n = start.length;
  let simplex = [start, ...steps.map((s, i) => start.map((v, j) => (j === i ? v + s : v)))].map((p) => ({
    p,
    v: f(p),
  }));
  for (let it = 0; it < (opts.iterations ?? 200 * n); it++) {
    simplex.sort((a, b) => a.v - b.v);
    if (Math.abs(simplex[n]!.v - simplex[0]!.v) < (opts.tolerance ?? 1e-4)) break;
    const centroid = start.map((_, j) => simplex.slice(0, n).reduce((s, q) => s + q.p[j]!, 0) / n);
    const along = (t: number) => centroid.map((c, j) => c + t * (simplex[n]!.p[j]! - c));
    const r = along(-1);
    const fr = f(r);
    if (fr < simplex[0]!.v) {
      const e = along(-2);
      const fe = f(e);
      simplex[n] = fe < fr ? { p: e, v: fe } : { p: r, v: fr };
    } else if (fr < simplex[n - 1]!.v) {
      simplex[n] = { p: r, v: fr };
    } else {
      const c = along(fr < simplex[n]!.v ? -0.5 : 0.5);
      const fc = f(c);
      if (fc < Math.min(fr, simplex[n]!.v)) simplex[n] = { p: c, v: fc };
      else {
        const best = simplex[0]!.p;
        simplex = simplex.map((q, i) =>
          i === 0
            ? q
            : (() => {
                const p = best.map((b, j) => b + 0.5 * (q.p[j]! - b));
                return { p, v: f(p) };
              })(),
        );
      }
    }
  }
  simplex.sort((a, b) => a.v - b.v);
  return { point: simplex[0]!.p, value: simplex[0]!.v };
}

export type EdgeRefinement = {
  pose: CameraPose;
  /** Mean truncated edge distance of the start and the result, full-image pixels at the finest level. */
  costBefore: number;
  costAfter: number;
  /** How far the camera moved on the ground (m) and in height. */
  shiftM: number;
};

const toDelta = (p: readonly number[]): PoseDelta => ({
  w: { x: p[0]!, y: p[1]!, z: p[2]! },
  dc: { x: p[3]!, y: p[4]!, z: p[5]! },
  logF: p[6]!,
});

/**
 * Moves `start` until `segments` (world) lie on the edges of `image`. `searchM` is how far the
 * ground corners may be off.
 */
export function refinePoseOnEdges(
  start: CameraPose,
  segments: readonly Segment3[],
  image: GrayImage,
  view: ImageView,
  opts: { searchM?: number } = {},
): EdgeRefinement {
  const searchM = opts.searchM ?? 5;
  const levels = [4, 2, 1].map((factor) => ({
    factor,
    map: edgeDistanceMap(downscale(image, factor)),
    view: { ...view, scale: view.scale / factor },
  }));
  const fine = levels[levels.length - 1]!;
  const costBefore = edgeCost(fine.map, start, segments, fine.view, 8);

  // 1. grid search of the camera position on the ground, coarsest map
  const coarse = levels[0]!;
  let best = { dx: 0, dy: 0, cost: edgeCost(coarse.map, start, segments, coarse.view, 6) };
  for (let dx = -searchM; dx <= searchM; dx += 0.5)
    for (let dy = -searchM; dy <= searchM; dy += 0.5) {
      const pose = perturb(start, { w: { x: 0, y: 0, z: 0 }, dc: { x: dx, y: dy, z: 0 } });
      const cost = edgeCost(coarse.map, pose, segments, coarse.view, 6);
      if (cost < best.cost) best = { dx, dy, cost };
    }

  // 2. Nelder–Mead on every level: rotation (rad), centre (m), log focal
  let p = [0, 0, 0, best.dx, best.dy, 0, 0];
  const truncs = [6, 6, 5];
  levels.forEach((level, i) => {
    const s = 1 / level.factor;
    const result = nelderMead(
      (q) => edgeCost(level.map, perturb(start, toDelta(q)), segments, level.view, truncs[i]!),
      p,
      [0.002 * s, 0.002 * s, 0.002 * s, 0.6 * s, 0.6 * s, 0.6 * s, 0.01 * s],
      { iterations: 400 },
    );
    p = result.point;
  });
  const pose = perturb(start, toDelta(p));
  return {
    pose,
    costBefore,
    costAfter: edgeCost(fine.map, pose, segments, fine.view, 8),
    shiftM: Math.hypot(p[3]!, p[4]!, p[5]!),
  };
}

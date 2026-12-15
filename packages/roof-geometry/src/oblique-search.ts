// Finds the house on a wide oblique crop when Fotoladu's ground corners put it far off (roadmap A2).
//
// Some flights' corners are 10–20 m off, so the house crop shows the lawn next door and the edge
// refinement (a few metres) cannot reach the roof. Two cues tell a roof from its surroundings:
// - the roof's outline, ridge and hips lie on brightness edges of the same direction (the edge
//   distance map of `refinePoseOnEdges`);
// - a roof is not vegetation: inside the projected roof, few pixels are clearly green.
// Search: slide the projected roof over the wide crop (a shift of the image = the principal point
// moves) and keep the place where the edges fit and the inside is least green.
import { projectPoint, type CameraPose } from './oblique-pose';
import {
  binOf,
  downscale,
  edgeDistanceMap,
  type GrayImage,
  type ImageView,
  type Segment3,
} from './oblique-refine';
import type { Vec2, Vec3 } from './types';

/** RGB, 3 bytes a pixel, row by row. */
export type RgbImage = { width: number; height: number; data: Uint8Array | Uint8ClampedArray };

/**
 * A pixel is vegetation when its excess green 2G − R − B is above this. It also catches dry grass
 * and bushes in shade, which a plain "G above R and B" misses (on a test house: lawn crops 73–98 %,
 * the crop with the house 36 % while its roof was still a few metres off).
 */
const EXCESS_GREEN = 15;
/** The house counts as missing from a crop when more of its roof than this is vegetation. */
export const MISSING_GREEN_SHARE = 0.55;
/** A place found by the search is taken only when less of the roof than this is vegetation. */
export const FOUND_GREEN_SHARE = 0.35;
/** The search scores every shift on a map no larger than this (pixels on the long side)… */
const SEARCH_MAP_PX = 320;
/** …and the best few places again on this finer one. */
const FINE_MAP_PX = 1000;
const CANDIDATES = 12;
/** On the fine map the edges decide; vegetation only breaks ties. */
const FINE_GREEN_WEIGHT = 0.5;
/**
 * A place is the house only when its edges fit at least this well (fine-map pixels), almost none of
 * it is vegetation, and it is clearly better than the best other place — a road or a neighbour's
 * roof must not tie. Set on two test houses: one in the open (house found: edges 1.1–2.3, 0–2 % green,
 * 0.55–1.4 ahead) and one under pines (wrong places: 2.8–3.3, 14–31 % green, 0.1–0.6 ahead).
 */
const MAX_FOUND_EDGE = 2.6;
const MAX_FOUND_GREEN = 0.12;
const MIN_LEAD = 0.3;
const EDGE_TRUNC = 6;
/** Weight of the green share against the edge cost (0–1 after dividing by the truncation). */
const GREEN_WEIGHT = 1.5;

/** The same camera with the image shifted by (dx, dy) full-frame pixels. */
export function shiftPose(pose: CameraPose, dx: number, dy: number): CameraPose {
  return { ...pose, cx: pose.cx + dx, cy: pose.cy + dy };
}

const isGreen = (data: RgbImage['data'], i: number) =>
  2 * data[i + 1]! - data[i]! - data[i + 2]! > EXCESS_GREEN;

/** The roof facets projected into image pixels (image pixel = (frame pixel − origin) · scale). */
function projectRings(rings: readonly (readonly Vec3[])[], pose: CameraPose, view: ImageView): Vec2[][] {
  const out: Vec2[][] = [];
  for (const ring of rings) {
    const pts = ring.map((p) => projectPoint(pose, p));
    if (pts.length < 3 || pts.some((p) => p === null)) continue;
    out.push(
      (pts as Vec2[]).map((p) => ({
        x: (p.x - view.originX) * view.scale,
        y: (p.y - view.originY) * view.scale,
      })),
    );
  }
  return out;
}

function inside(p: Vec2, ring: readonly Vec2[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/** Points on a `stepPx` grid inside the projected roof (image pixels). */
export function roofSamples(
  rings: readonly (readonly Vec3[])[],
  pose: CameraPose,
  view: ImageView,
  stepPx = 3,
): Vec2[] {
  const polys = projectRings(rings, pose, view);
  const all = polys.flat();
  if (all.length === 0) return [];
  const x0 = Math.floor(Math.min(...all.map((p) => p.x)));
  const x1 = Math.ceil(Math.max(...all.map((p) => p.x)));
  const y0 = Math.floor(Math.min(...all.map((p) => p.y)));
  const y1 = Math.ceil(Math.max(...all.map((p) => p.y)));
  const out: Vec2[] = [];
  for (let y = y0; y <= y1; y += stepPx)
    for (let x = x0; x <= x1; x += stepPx) {
      const p = { x, y };
      if (polys.some((ring) => inside(p, ring))) out.push(p);
    }
  return out;
}

/**
 * Share of the samples (moved by `offset`) that are vegetation. A sample off the image counts as
 * vegetation: the roof is not there.
 */
export function vegetationShare(
  img: RgbImage,
  samples: readonly Vec2[],
  offset: Vec2 = { x: 0, y: 0 },
): number {
  if (samples.length === 0) return 1;
  let green = 0;
  for (const s of samples) {
    const x = Math.round(s.x + offset.x);
    const y = Math.round(s.y + offset.y);
    if (x < 0 || y < 0 || x >= img.width || y >= img.height || isGreen(img.data, (y * img.width + x) * 3))
      green++;
  }
  return green / samples.length;
}

/** Box-filter downscale of an RGB image by an integer factor. */
function downscaleRgb(img: RgbImage, factor: number): RgbImage {
  if (factor <= 1) return img;
  const w = Math.floor(img.width / factor);
  const h = Math.floor(img.height / factor);
  const data = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let dy = 0; dy < factor; dy++)
          for (let dx = 0; dx < factor; dx++)
            s += img.data[((y * factor + dy) * img.width + x * factor + dx) * 3 + c]!;
        data[(y * w + x) * 3 + c] = Math.round(s / (factor * factor));
      }
  return { width: w, height: h, data };
}

function grayOfRgb(img: RgbImage): GrayImage {
  const data = new Uint8Array(img.width * img.height);
  for (let i = 0; i < data.length; i++)
    data[i] = Math.round(
      0.299 * img.data[i * 3]! + 0.587 * img.data[i * 3 + 1]! + 0.114 * img.data[i * 3 + 2]!,
    );
  return { width: img.width, height: img.height, data };
}

export type HouseSearch = {
  /** Shift of the image in full-frame pixels: use `shiftPose(start, dx, dy)`. */
  dx: number;
  dy: number;
  /** Vegetation share inside the roof at the start and at the place found. */
  greenBefore: number;
  greenAfter: number;
  /** Mean truncated edge distance (search-map pixels) at the start and at the place found. */
  edgeBefore: number;
  edgeAfter: number;
  /** Edge distance of the best other place (at least half a house away): close to `edgeAfter` = unsure. */
  edgeRunnerUp: number;
  /** True when the place found is a roof: little vegetation and edges at least as close as at the start. */
  found: boolean;
};

type Level = {
  factor: number;
  rgb: RgbImage;
  width: number;
  height: number;
  samples: Vec2[];
  edgeAt: (ox: number, oy: number) => number;
};

/** The image at 1/`factor` with the roof's inside samples and its edge points at the start pose. */
function levelOf(
  start: CameraPose,
  rings: readonly (readonly Vec3[])[],
  segments: readonly Segment3[],
  image: RgbImage,
  view: ImageView,
  factor: number,
): Level {
  const rgb = downscaleRgb(image, factor);
  const map = edgeDistanceMap(downscale(grayOfRgb(image), factor));
  const v = { ...view, scale: view.scale / factor };
  const edgePts: { x: number; y: number; dist: Float32Array }[] = [];
  for (const [a, b] of segments) {
    const pa = projectPoint(start, a);
    const pb = projectPoint(start, b);
    if (!pa || !pb) continue;
    const ax = (pa.x - v.originX) * v.scale;
    const ay = (pa.y - v.originY) * v.scale;
    const bx = (pb.x - v.originX) * v.scale;
    const by = (pb.y - v.originY) * v.scale;
    // the segment's normal picks the map of edges that run the same way
    const dist = map.maps[binOf(Math.atan2(bx - ax, -(by - ay)))]!;
    const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
    for (let i = 0; i <= n; i++)
      edgePts.push({ x: ax + ((bx - ax) * i) / n, y: ay + ((by - ay) * i) / n, dist });
  }
  const edgeAt = (ox: number, oy: number) => {
    if (edgePts.length === 0) return EDGE_TRUNC;
    let sum = 0;
    for (const p of edgePts) {
      const x = Math.round(p.x + ox);
      const y = Math.round(p.y + oy);
      const d = x >= 0 && y >= 0 && x < map.width && y < map.height ? p.dist[y * map.width + x]! : EDGE_TRUNC;
      sum += Math.min(d, EDGE_TRUNC);
    }
    return sum / edgePts.length;
  };
  return {
    factor,
    rgb,
    width: rgb.width,
    height: rgb.height,
    samples: roofSamples(rings, start, v, 2),
    edgeAt,
  };
}

/**
 * Slides the projected roof over `image` (a wide crop around where the corners put the house) and
 * returns the shift where it fits best. `rings` and `segments` are the roof in the world frame of
 * `start` (as for `refinePoseOnEdges`).
 *
 * Coarse to fine: on a small map every shift is scored (edges + vegetation) and the best few places
 * are kept; each is then scored again on a finer map, where a roof's outline and ridge line up with
 * the photo's edges and a paved yard's do not.
 */
export function searchHouse(
  start: CameraPose,
  rings: readonly (readonly Vec3[])[],
  segments: readonly Segment3[],
  image: RgbImage,
  view: ImageView,
): HouseSearch {
  const longest = Math.max(image.width, image.height);
  const coarse = levelOf(
    start,
    rings,
    segments,
    image,
    view,
    Math.max(1, Math.ceil(longest / SEARCH_MAP_PX)),
  );
  const fine = levelOf(start, rings, segments, image, view, Math.max(1, Math.ceil(longest / FINE_MAP_PX)));
  const greenBefore = vegetationShare(fine.rgb, fine.samples);
  const edgeBefore = fine.edgeAt(0, 0);
  const none: HouseSearch = {
    dx: 0,
    dy: 0,
    greenBefore,
    greenAfter: greenBefore,
    edgeBefore,
    edgeAfter: edgeBefore,
    edgeRunnerUp: EDGE_TRUNC,
    found: false,
  };
  if (coarse.samples.length === 0 || fine.samples.length === 0) return none;

  // 1. every shift on the coarse map that keeps the roof on it
  const xs = coarse.samples.map((s) => s.x);
  const ys = coarse.samples.map((s) => s.y);
  const places: { ox: number; oy: number; score: number }[] = [];
  for (let oy = Math.ceil(-Math.min(...ys)); oy <= coarse.height - 1 - Math.max(...ys); oy++)
    for (let ox = Math.ceil(-Math.min(...xs)); ox <= coarse.width - 1 - Math.max(...xs); ox++) {
      const green = vegetationShare(coarse.rgb, coarse.samples, { x: ox, y: oy });
      if (green > FOUND_GREEN_SHARE + 0.2) continue;
      places.push({ ox, oy, score: coarse.edgeAt(ox, oy) / EDGE_TRUNC + GREEN_WEIGHT * green });
    }
  places.sort((a, b) => a.score - b.score);
  // the best places at least half a house apart
  const apart = Math.max(
    3,
    0.5 * Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)),
  );
  const kept: typeof places = [];
  for (const p of places) {
    if (kept.length >= CANDIDATES) break;
    if (kept.every((k) => Math.hypot(k.ox - p.ox, k.oy - p.oy) >= apart)) kept.push(p);
  }

  // 2. each on the fine map, searched around its coarse cell
  const ratio = coarse.factor / fine.factor;
  const reach = Math.ceil(ratio);
  const results: { ox: number; oy: number; score: number; green: number; edge: number }[] = [];
  for (const k of kept) {
    let best = { ox: 0, oy: 0, score: Infinity, green: 1, edge: EDGE_TRUNC };
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const ox = Math.round(k.ox * ratio) + dx;
        const oy = Math.round(k.oy * ratio) + dy;
        const green = vegetationShare(fine.rgb, fine.samples, { x: ox, y: oy });
        if (green >= FOUND_GREEN_SHARE) continue;
        const edge = fine.edgeAt(ox, oy);
        const score = edge / EDGE_TRUNC + FINE_GREEN_WEIGHT * green;
        if (score < best.score) best = { ox, oy, score, green, edge };
      }
    if (best.score < Infinity) results.push(best);
  }
  results.sort((a, b) => a.score - b.score);
  const best = results[0];
  if (!best) return none;
  const far = apart * ratio;
  const runnerUp = results.find((r) => Math.hypot(r.ox - best.ox, r.oy - best.oy) >= far);
  // map pixels → frame pixels
  const toFrame = fine.factor / view.scale;
  return {
    dx: best.ox * toFrame,
    dy: best.oy * toFrame,
    greenBefore,
    greenAfter: best.green,
    edgeBefore,
    edgeAfter: best.edge,
    edgeRunnerUp: runnerUp?.edge ?? EDGE_TRUNC,
    found:
      best.edge <= edgeBefore + 0.25 &&
      best.edge <= MAX_FOUND_EDGE &&
      best.green < MAX_FOUND_GREEN &&
      (runnerUp === undefined || runnerUp.edge - best.edge >= MIN_LEAD),
  };
}

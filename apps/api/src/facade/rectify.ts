// A photo quad of a wall, mapped onto the LOD2 rectangle of that wall.
// The model marks pixels. Metres come from lengthM × heightM, not from the model's guess.
import type { FacadeOpening } from './types';
import { clampOpening, eaveMetres } from './walls';

export type Px = { x: number; y: number };

export type WallQuad = {
  groundLeft: Px;
  groundRight: Px;
  eaveRight: Px;
  eaveLeft: Px;
};

export type PixelBox = {
  kind?: 'window' | 'door';
  x: number;
  y: number;
  w: number;
  h: number;
};

export type ImageSize = { widthPx: number; heightPx: number };

/** Center and size may each miss the wall by this fraction and still count as the same opening. */
export const WALL_FRACTION = 0.05;

type MapPoint = (x: number, y: number) => Px | null;

function solveLinear(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    }
    const pivotRow = m[pivot]!;
    if (Math.abs(pivotRow[col]!) < 1e-10) return null;
    if (pivot !== col) {
      m[pivot] = m[col]!;
      m[col] = pivotRow;
    }
    const div = m[col]![col]!;
    for (let c = col; c <= n; c++) m[col]![c]! /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = m[r]![col]!;
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) m[r]![c]! -= factor * m[col]![c]!;
    }
  }
  return m.map((row) => row[n]!);
}

function homography(src: Px[], dst: Px[]): MapPoint | null {
  const rows: number[][] = [];
  const rhs: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i]!;
    const { x: u, y: v } = dst[i]!;
    rows.push([x, y, 1, 0, 0, 0, -x * u, -y * u]);
    rhs.push(u);
    rows.push([0, 0, 0, x, y, 1, -x * v, -y * v]);
    rhs.push(v);
  }
  const h = solveLinear(rows, rhs);
  if (!h) return null;
  return (x, y) => {
    const den = h[6]! * x + h[7]! * y + 1;
    if (!Number.isFinite(den) || Math.abs(den) < 1e-8) return null;
    const u = (h[0]! * x + h[1]! * y + h[2]!) / den;
    const v = (h[3]! * x + h[4]! * y + h[5]!) / den;
    if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
    return { x: u, y: v };
  };
}

function cross(o: Px, a: Px, b: Px): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** Smallest wall in a customer's photo, px². */
export const MIN_QUAD_AREA_PX = 8_000;
/**
 * A3: smallest wall on an oblique house crop, px². The crops are 3–8 cm per pixel, so a 14 m wall is
 * only some 2 500 px²; a window is still 10–20 px wide.
 */
export const MIN_OBLIQUE_QUAD_AREA_PX = 1_500;

/** A folded or hairline quad cannot be a wall seen in perspective. */
export function isUsableQuad(quad: WallQuad, minAreaPx = MIN_QUAD_AREA_PX): boolean {
  const pts = [quad.groundLeft, quad.groundRight, quad.eaveRight, quad.eaveLeft];
  if (pts.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return false;
  let sign = 0;
  let area = 0;
  for (let i = 0; i < 4; i++) {
    const c = cross(pts[i]!, pts[(i + 1) % 4]!, pts[(i + 2) % 4]!);
    area += pts[i]!.x * pts[(i + 1) % 4]!.y - pts[(i + 1) % 4]!.x * pts[i]!.y;
    if (Math.abs(c) < 1) return false;
    const s = Math.sign(c);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return Math.abs(area) / 2 > minAreaPx;
}

function insideImage(p: Px, image: ImageSize): boolean {
  const mx = image.widthPx * 0.04;
  const my = image.heightPx * 0.04;
  return p.x >= -mx && p.y >= -my && p.x <= image.widthPx + mx && p.y <= image.heightPx + my;
}

function lineDistance(p: Px, a: Px, b: Px): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs(dx * (a.y - p.y) - dy * (a.x - p.x)) / len;
}

function overhangMetres(quad: WallQuad, outer: [Px, Px], heightM: number): number | null {
  const left = Math.hypot(quad.eaveLeft.x - quad.groundLeft.x, quad.eaveLeft.y - quad.groundLeft.y);
  const right = Math.hypot(quad.eaveRight.x - quad.groundRight.x, quad.eaveRight.y - quad.groundRight.y);
  const wallPx = (left + right) / 2;
  if (wallPx < 8) return null;
  const mid = { x: (outer[0].x + outer[1].x) / 2, y: (outer[0].y + outer[1].y) / 2 };
  const dist = lineDistance(mid, quad.eaveLeft, quad.eaveRight);
  return eaveMetres((dist / wallPx) * heightM);
}

/**
 * Where a pixel box sits on the wall. The box's centre gives the place; its width and height come from
 * the mid-lines (left–right through the centre, top–bottom through the centre). An image-aligned box on
 * a wall seen at an angle (an oblique aerial crop, A5) is a parallelogram on the wall: its corners
 * reach far past the opening, its mid-lines do not. Rejected only when the centre is off the wall; the
 * size is then kept on the wall by `clampOpening`.
 */
function boxFractions(
  map: MapPoint,
  box: PixelBox,
  image: ImageSize,
): { centerAlong: number; width: number; sill: number; height: number } | null {
  if (!(box.w > 1) || !(box.h > 1)) return null;
  const at = (x: number, y: number) => map(x / image.widthPx, y / image.heightPx);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const c = at(cx, cy);
  const left = at(box.x, cy);
  const right = at(box.x + box.w, cy);
  const top = at(cx, box.y);
  const bottom = at(cx, box.y + box.h);
  if (!c || !left || !right || !top || !bottom) return null;
  const width = Math.abs(right.x - left.x);
  const height = Math.abs(top.y - bottom.y);
  if (c.x < -0.05 || c.x > 1.05 || c.y < -0.05 || c.y > 1.05) return null;
  return { centerAlong: c.x, width, sill: c.y - height / 2, height };
}

export type RectifiedWall = {
  openings: FacadeOpening[];
  overhangM: number | null;
  /**
   * CC-16: how far the roof ends past the wall's left and right corner, as a share of the wall's width
   * (the wall in the photo, not the LOD2 edge). The overhang of the walls round those corners.
   */
  roofEnds: { left: number | null; right: number | null };
  /** Top of a shelter where it meets the wall, in metres. */
  shelterTopM: number | null;
};

/**
 * Maps `quad` onto the wall rectangle. Returns null when the quad is folded, tiny, or outside the photo.
 * Opening fractions are of `lengthM` and `heightM`.
 */
export function rectifyWall(input: {
  quad: WallQuad;
  lengthM: number;
  heightM: number;
  openings: PixelBox[];
  image: ImageSize;
  eaveOuter?: [Px, Px] | null;
  shelter?: PixelBox | null;
  /** CC-16: the roof's outer end past the wall's left and right corner, about eave height. */
  roofLeft?: Px | null;
  roofRight?: Px | null;
  /** How far those ends stand in front of the wall (its own overhang), m. Default typical. */
  roofEndDepthM?: number;
  /** Smallest usable wall in this image, px² (A3: smaller on oblique crops). */
  minAreaPx?: number;
}): RectifiedWall | null {
  const { quad, image } = input;
  if (!(input.lengthM > 0) || !(input.heightM > 0)) return null;
  if (!isUsableQuad(quad, input.minAreaPx)) return null;
  const corners = [quad.groundLeft, quad.groundRight, quad.eaveRight, quad.eaveLeft];
  if (corners.some((p) => !insideImage(p, image))) return null;

  const src = corners.map((p) => ({ x: p.x / image.widthPx, y: p.y / image.heightPx }));
  const dst = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  const map = homography(src, dst);
  if (!map) return null;
  for (let i = 0; i < 4; i++) {
    const back = map(src[i]!.x, src[i]!.y);
    if (!back || Math.hypot(back.x - dst[i]!.x, back.y - dst[i]!.y) > 0.02) return null;
  }

  const openings: FacadeOpening[] = [];
  for (const box of input.openings) {
    const frac = boxFractions(map, box, image);
    if (!frac) continue;
    const opening = clampOpening({ kind: box.kind, ...frac });
    if (opening) openings.push(opening);
  }

  let shelterTopM: number | null = null;
  if (input.shelter) {
    const frac = boxFractions(map, input.shelter, image);
    if (frac) {
      const top = (frac.sill + frac.height) * input.heightM;
      if (top >= 1.2 && top <= input.heightM + 0.05) shelterTopM = Math.round(top * 100) / 100;
    }
  }

  // The roof's end mapped onto the wall plane: past the left corner x < 0, past the right one x > 1.
  // Its height must be about the eave's (0 = ground, 1 = eave), or it is some other point. The end sticks
  // out in front of the wall too (by the other overhang), so only a wall seen about straight on counts:
  // at an angle that offset lands far past the far corner (a test house from the north-west: 0.38 of the
  // wall against about 0.12 straight on).
  const frontal = isFrontal(quad);
  const roofEnd = (p: Px | null | undefined, side: 'left' | 'right'): number | null => {
    if (!frontal || !p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
    // The end is nearer the camera than the wall (by about a typical overhang), so it looks further out
    // from the photo's centre than a point on the wall would; pull it back by (d - depth) / d. The camera
    // distance d comes from the wall's width in pixels and a phone's usual lens (no EXIF here).
    const widthPx =
      (Math.hypot(quad.groundRight.x - quad.groundLeft.x, quad.groundRight.y - quad.groundLeft.y) +
        Math.hypot(quad.eaveRight.x - quad.eaveLeft.x, quad.eaveRight.y - quad.eaveLeft.y)) /
      2;
    const distanceM = (PHONE_FOCAL_SHARE * image.widthPx * input.lengthM) / Math.max(1, widthPx);
    const pull = Math.max(0.5, (distanceM - (input.roofEndDepthM ?? ROOF_END_DEPTH_M)) / distanceM);
    const cx = image.widthPx / 2;
    const cy = image.heightPx / 2;
    const at = map((cx + (p.x - cx) * pull) / image.widthPx, (cy + (p.y - cy) * pull) / image.heightPx);
    if (!at || at.y < 0.6 || at.y > 1.6) return null;
    const past = side === 'left' ? -at.x : at.x - 1;
    return past >= 0 && past <= MAX_ROOF_END ? past : null;
  };

  return {
    openings,
    overhangM: input.eaveOuter ? overhangMetres(quad, input.eaveOuter, input.heightM) : null,
    roofEnds: { left: roofEnd(input.roofLeft, 'left'), right: roofEnd(input.roofRight, 'right') },
    shelterTopM,
  };
}

/** A phone's main camera: focal length as a share of the image width (about 26 mm equivalent). */
export const PHONE_FOCAL_SHARE = 0.75;
/** A roof end stands this far in front of the wall below it unless known better (typical eave), m. */
export const ROOF_END_DEPTH_M = 0.5;

/** Corner heights in the photo further apart than this ratio: the wall is seen at an angle. */
export const MAX_FRONTAL_RATIO = 1.35;

/** The wall is seen about straight on: its two corners look about as tall. */
export function isFrontal(quad: WallQuad): boolean {
  const left = Math.hypot(quad.eaveLeft.x - quad.groundLeft.x, quad.eaveLeft.y - quad.groundLeft.y);
  const right = Math.hypot(quad.eaveRight.x - quad.groundRight.x, quad.eaveRight.y - quad.groundRight.y);
  return Math.min(left, right) > 0 && Math.max(left, right) / Math.min(left, right) <= MAX_FRONTAL_RATIO;
}

/** A roof end further past the corner than this share of the wall is a misread (or another roof). */
export const MAX_ROOF_END = 0.35;

/**
 * Overhangs in metres from roof ends past a wall's corners (shares of that wall). The LOD2 edge under the
 * roof is the wall plus both overhangs, so the wall is `lengthM / (1 + left + right)`; a side not seen is
 * taken to be like the other.
 */
export function roofEndMetres(
  lengthM: number,
  ends: { left: number | null; right: number | null },
): { left: number | null; right: number | null } {
  const { left, right } = ends;
  if (left === null && right === null) return { left: null, right: null };
  const wall = lengthM / (1 + (left ?? right!) + (right ?? left!));
  const metres = (share: number | null) => (share === null ? null : Math.round(share * wall * 100) / 100);
  return { left: metres(left), right: metres(right) };
}

/** Several readings of one overhang: the median, so one misread photo does not pull it. */
export function medianOverhang(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const median = s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
  return Math.round(median * 100) / 100;
}

function sameOpening(a: FacadeOpening, b: FacadeOpening): boolean {
  return (
    a.kind === b.kind &&
    Math.abs(a.centerAlong - b.centerAlong) <= WALL_FRACTION &&
    Math.abs(a.width - b.width) <= WALL_FRACTION &&
    Math.abs(a.sill - b.sill) <= WALL_FRACTION &&
    Math.abs(a.height - b.height) <= WALL_FRACTION
  );
}

/**
 * One successful photo is measured. Two photos that disagree by more than 5% of the wall stay approximate.
 */
export function mergeReadings(
  readings: FacadeOpening[][],
): { openings: FacadeOpening[]; accuracy: 'measured' | 'approximate' } | null {
  if (readings.length === 0) return null;
  const richest = readings.reduce((a, b) => (a.length >= b.length ? a : b));
  if (readings.length === 1) return { openings: readings[0]!, accuracy: 'measured' };
  const first = [...readings[0]!].sort((a, b) => a.centerAlong - b.centerAlong);
  for (const other of readings.slice(1)) {
    const sorted = [...other].sort((a, b) => a.centerAlong - b.centerAlong);
    if (sorted.length !== first.length || sorted.some((opening, i) => !sameOpening(opening, first[i]!))) {
      return { openings: richest, accuracy: 'approximate' };
    }
  }
  return { openings: first, accuracy: 'measured' };
}

/** Average when every reading is within 5 cm. A wider spread is not a measurement. */
export function mergeOverhangs(values: number[]): number | null {
  if (values.length === 0) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (max - min > 0.05) return null;
  return Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 100) / 100;
}

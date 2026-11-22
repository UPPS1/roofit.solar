// Panel layout. Rules: docs/domain/roof-measurements.md §3.4 (layout) and §3.5 (simple production).
import type {
  FacetLayout,
  LayoutParams,
  PanelLayout,
  PlacedPanel,
  Product,
  Setbacks,
} from '@roofit/contracts';
import type { RoofEdge } from './edges';
import { THRESHOLD_EPS, type FacetMeasurement } from './facet';
import { ringToGeoJson } from './geojson';
import { analyzeRoof, type MeasureRules } from './measure';
import type { RoofModel, Vec2, Vec3 } from './types';

export const DEFAULT_SETBACKS: Setbacks = {
  eaveM: 0.3,
  ridgeM: 0.3,
  rakeM: 0.3,
  hipValleyM: 0.3,
  obstacleM: 0.3,
};

export type LayoutInput = {
  setbacks?: Partial<Setbacks>;
  mounting?: LayoutParams['mounting'];
  includeFacetIds?: string[] | null;
  minFacetAreaM2?: number;
};

export type LayoutOptions = {
  /** Offsets tried along each axis (§3.4: 10 → 10 × 10 grid positions). */
  offsetSteps?: number;
  /** Specific yield kWh/kWp for a facet; default `simpleSpecificYield` (§3.5 `simple`). */
  specificYield?: (azimuthDeg: number, pitchDeg: number) => number;
  measureRules?: Partial<MeasureRules>;
};

/** `PanelLayout` without the fields the API assigns (`id`, `createdAt`). */
export type PanelLayoutResult = Omit<PanelLayout, 'id' | 'createdAt'>;

const NORTH = new Set(['N', 'NE', 'NW']);
const MAX_PITCH_DEG = 60;
const RAD = Math.PI / 180;

// ---------- §3.5 simple production estimate [vaikimisi, ligikaudne] ----------

/** kWh/kWp for a south-facing roof at 30–40° in Estonia (§3.5). */
export const BASE_SPECIFIC_YIELD = 950;
/** Factor by deviation from south (degrees). Approximate, to be confirmed with PVGIS. */
const ORIENTATION_FACTORS: [number, number][] = [
  [0, 1.0],
  [45, 0.95],
  [90, 0.8],
  [135, 0.62],
  [180, 0.55],
];
/** Factor by pitch (degrees) for a south-facing roof. Approximate, to be confirmed with PVGIS. */
const PITCH_FACTORS: [number, number][] = [
  [0, 0.87],
  [15, 0.95],
  [30, 1.0],
  [40, 1.0],
  [50, 0.97],
  [60, 0.91],
  [90, 0.7],
];

function interpolate(table: [number, number][], x: number): number {
  if (x <= table[0]![0]) return table[0]![1];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i]!;
    const [x0, y0] = table[i - 1]!;
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return table[table.length - 1]![1];
}

/** §3.5 `simple`: 950 kWh/kWp × orientation factor × pitch factor. Flat facets (< 5°) ignore azimuth. */
export function simpleSpecificYield(azimuthDeg: number, pitchDeg: number): number {
  const deviation = Math.abs(((azimuthDeg - 180 + 540) % 360) - 180);
  const orientation = pitchDeg < 5 ? 1 : interpolate(ORIENTATION_FACTORS, deviation);
  return BASE_SPECIFIC_YIELD * orientation * interpolate(PITCH_FACTORS, pitchDeg);
}

export const SIMPLE_PRODUCTION_ASSUMPTIONS =
  'Lihtne hinnang (§3.5): 950 kWh/kWp lõunasuunal 30–40° kaldega, korrutatud suuna- ja kaldeteguriga ' +
  '[vaikimisi, ligikaudne]. Varjutust ja kadusid eraldi ei arvestata. Täpsem hinnang: PVGIS.';

// ---------- facet-plane coordinates ----------

/**
 * Facet plane coordinates: `u` horizontal along the facet, `v` up the slope (true length, from the
 * lowest point). Flat facets use the direction of their longest edge as `u`.
 */
type Frame = {
  toUV: (p: Vec2) => Vec2;
  toPlan: (q: Vec2) => Vec3;
};

function frameFor(vertices: ReadonlyArray<Vec3>, m: FacetMeasurement): Frame {
  const { a, b, c } = m.plane;
  const slope = Math.hypot(a, b);
  let ux: number;
  let uy: number;
  if (m.pitchDeg >= 0.5) {
    // uphill unit (plan) = (a, b) / slope; u = uphill rotated −90° (horizontal along the contour)
    ux = b / slope;
    uy = -a / slope;
  } else {
    let best = 0;
    ux = 1;
    uy = 0;
    for (let i = 0; i < vertices.length; i++) {
      const p = vertices[i]!;
      const q = vertices[(i + 1) % vertices.length]!;
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      if (len > best) {
        best = len;
        ux = (q.x - p.x) / len;
        uy = (q.y - p.y) / len;
      }
    }
  }
  // uphill direction in plan (perpendicular to u, pointing to increasing z on sloped facets)
  let wx = -uy;
  let wy = ux;
  if (m.pitchDeg >= 0.5 && wx * a + wy * b < 0) {
    wx = -wx;
    wy = -wy;
  }
  const cos = Math.cos(m.pitchDeg * RAD);
  const o = vertices[0]!;
  return {
    toUV: (p) => {
      const dx = p.x - o.x;
      const dy = p.y - o.y;
      return { x: dx * ux + dy * uy, y: (dx * wx + dy * wy) / cos };
    },
    toPlan: (q) => {
      const s = q.y * cos;
      const x = o.x + q.x * ux + s * wx;
      const y = o.y + q.x * uy + s * wy;
      return { x, y, z: a * x + b * y + c };
    },
  };
}

// ---------- 2D helpers (u, v) ----------

type Box = { u0: number; v0: number; u1: number; v1: number };
type Seg = { a: Vec2; b: Vec2; setback: number };

function pointInPolygon(p: Vec2, ring: ReadonlyArray<Vec2>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function pointSegDist(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

function pointBoxDist(p: Vec2, b: Box): number {
  const dx = Math.max(b.u0 - p.x, 0, p.x - b.u1);
  const dy = Math.max(b.v0 - p.y, 0, p.y - b.v1);
  return Math.hypot(dx, dy);
}

/** Liang–Barsky: does segment ab intersect the closed box? */
function segIntersectsBox(a: Vec2, b: Vec2, box: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const clip = (p: number, q: number) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  return (
    clip(-dx, a.x - box.u0) && clip(dx, box.u1 - a.x) && clip(-dy, a.y - box.v0) && clip(dy, box.v1 - a.y)
  );
}

function segBoxDist(a: Vec2, b: Vec2, box: Box): number {
  if (segIntersectsBox(a, b, box)) return 0;
  const corners = [
    { x: box.u0, y: box.v0 },
    { x: box.u1, y: box.v0 },
    { x: box.u1, y: box.v1 },
    { x: box.u0, y: box.v1 },
  ];
  return Math.min(pointBoxDist(a, box), pointBoxDist(b, box), ...corners.map((c) => pointSegDist(c, a, b)));
}

function setbackFor(type: RoofEdge['type'], s: Setbacks): number {
  switch (type) {
    case 'eave':
      return s.eaveM;
    case 'ridge':
      return s.ridgeM;
    case 'hip':
    case 'valley':
      return s.hipValleyM;
    default:
      return s.rakeM; // rake and wall (roof meets a higher wall)
  }
}

type FacetGeometry = {
  polygon: Vec2[];
  segments: Seg[];
  obstacles: { ring: Vec2[]; setback: number }[];
};

function boxValid(box: Box, g: FacetGeometry): boolean {
  const corners = [
    { x: box.u0, y: box.v0 },
    { x: box.u1, y: box.v0 },
    { x: box.u1, y: box.v1 },
    { x: box.u0, y: box.v1 },
  ];
  for (const c of corners) if (!pointInPolygon(c, g.polygon)) return false;
  for (const s of g.segments)
    if (segBoxDist(s.a, s.b, box) < Math.max(s.setback, 1e-6) - THRESHOLD_EPS) return false;
  for (const o of g.obstacles) {
    const n = o.ring.length;
    for (let i = 0; i < n; i++) {
      if (segBoxDist(o.ring[i]!, o.ring[(i + 1) % n]!, box) < Math.max(o.setback, 1e-6) - THRESHOLD_EPS)
        return false;
    }
    if (pointInPolygon({ x: (box.u0 + box.u1) / 2, y: (box.v0 + box.v1) / 2 }, o.ring)) return false;
  }
  return true;
}

/**
 * Area (m², in the roof plane) of the facet that respects all setbacks, sampled on a 0.2 m grid.
 * Stops once `stopAtM2` is reached: only the comparison with the minimum area matters.
 */
function usableAreaM2(g: FacetGeometry, stopAtM2 = Infinity): number {
  const step = 0.2;
  const us = g.polygon.map((p) => p.x);
  const vs = g.polygon.map((p) => p.y);
  let count = 0;
  for (let u = Math.min(...us) + step / 2; u < Math.max(...us); u += step) {
    for (let v = Math.min(...vs) + step / 2; v < Math.max(...vs); v += step) {
      const p = { x: u, y: v };
      if (!pointInPolygon(p, g.polygon)) continue;
      if (g.segments.some((s) => pointSegDist(p, s.a, s.b) < s.setback)) continue;
      if (
        g.obstacles.some(
          (o) =>
            pointInPolygon(p, o.ring) ||
            o.ring.some((q, i) => pointSegDist(p, q, o.ring[(i + 1) % o.ring.length]!) < o.setback),
        )
      )
        continue;
      count++;
      if (count * step * step >= stopAtM2) return count * step * step;
    }
  }
  return count * step * step;
}

/** Best grid placement over `steps × steps` offsets; returns the panel boxes (u, v). */
function placeGrid(g: FacetGeometry, pw: number, ph: number, steps: number): Box[] {
  const us = g.polygon.map((p) => p.x);
  const vs = g.polygon.map((p) => p.y);
  const [umin, umax, vmin, vmax] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  // very large (commercial) facets: fewer offsets keep the run time bounded
  const cells = ((umax - umin) / pw) * ((vmax - vmin) / ph);
  if (cells > 5000) steps = Math.min(steps, 3);
  let best: Box[] = [];
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      const ou = umin + (i * pw) / steps;
      const ov = vmin + (j * ph) / steps;
      const boxes: Box[] = [];
      for (let u = ou; u + pw <= umax + THRESHOLD_EPS; u += pw) {
        for (let v = ov; v + ph <= vmax + THRESHOLD_EPS; v += ph) {
          const box = { u0: u, v0: v, u1: u + pw, v1: v + ph };
          if (boxValid(box, g)) boxes.push(box);
        }
      }
      if (boxes.length > best.length) best = boxes;
    }
  }
  return best;
}

/**
 * Panel layout for a roof (§3.4). Each facet is laid out in its own plane: modules are aligned with the
 * slope (`along_slope`: product length up the slope), placed on a grid with `offsetSteps²` offsets, and
 * every module keeps the edge-type setbacks and the obstacle clearance. Facets are excluded by the
 * §3.4 rules unless `includeFacetIds` lists them explicitly.
 */
export function layoutPanels(
  model: RoofModel,
  product: Product,
  input: LayoutInput = {},
  options: LayoutOptions = {},
): PanelLayoutResult {
  if (!(product.widthM > 0 && product.lengthM > 0 && product.powerWp > 0)) {
    throw new RangeError('product widthM, lengthM and powerWp must be positive');
  }
  const setbacks: Setbacks = { ...DEFAULT_SETBACKS, ...input.setbacks };
  const mounting = input.mounting ?? 'along_slope';
  const includeFacetIds = input.includeFacetIds ?? null;
  const minFacetAreaM2 = input.minFacetAreaM2 ?? 4;
  const steps = options.offsetSteps ?? 10;
  const yieldFn = options.specificYield ?? simpleSpecificYield;
  const [pw, ph] =
    mounting === 'along_slope' ? [product.widthM, product.lengthM] : [product.lengthM, product.widthM];

  const a = analyzeRoof(model, options.measureRules);
  const panels: PlacedPanel[] = [];
  const perFacet: FacetLayout[] = [];
  let usableTotal = 0;

  a.facets.forEach((f, k) => {
    // Canopies stay in the measured model (the 3D draws them) but are not an automatic panel roof.
    // The id survives a contract round-trip, which has no role field. An explicit include list can
    // still place modules on one.
    const cover = f.role === 'cover' || /^C\d+$/.test(f.id);
    if (cover && !includeFacetIds?.includes(f.id)) return;
    const m = a.measurements[k]!;
    const frame = frameFor(f.vertices, m);
    const g: FacetGeometry = {
      polygon: f.vertices.map((v) => frame.toUV(v)),
      segments: a.edges
        .filter((e) => e.facetIds.includes(f.id))
        .map((e) => ({
          a: frame.toUV(e.start),
          b: frame.toUV(e.end),
          setback: setbackFor(e.type, setbacks),
        })),
      obstacles: a.obstacles.map((o) => ({
        ring: o.footprint.map((v) => frame.toUV(v)),
        setback: setbacks.obstacleM,
      })),
    };

    let excludedReason: FacetLayout['excludedReason'] = null;
    if (includeFacetIds) {
      if (!includeFacetIds.includes(f.id)) excludedReason = 'EXCLUDED_BY_USER';
    } else if (NORTH.has(m.orientation)) excludedReason = 'NORTH_FACING';
    else if (m.pitchDeg > MAX_PITCH_DEG + THRESHOLD_EPS) excludedReason = 'TOO_STEEP';
    else if (usableAreaM2(g, minFacetAreaM2) < minFacetAreaM2 - THRESHOLD_EPS) excludedReason = 'TOO_SMALL';

    const boxes = excludedReason ? [] : placeGrid(g, pw, ph, steps);
    boxes.forEach((b) => {
      const ring = [
        { x: b.u0, y: b.v0 },
        { x: b.u1, y: b.v0 },
        { x: b.u1, y: b.v1 },
        { x: b.u0, y: b.v1 },
      ].map((q) => frame.toPlan(q));
      panels.push({ id: `P${panels.length + 1}`, facetId: f.id, polygon: ringToGeoJson(ring) });
    });
    const kwp = (boxes.length * product.powerWp) / 1000;
    usableTotal += boxes.length * pw * ph;
    perFacet.push({
      facetId: f.id,
      included: excludedReason === null,
      panelCount: boxes.length,
      kwp,
      annualKwh: kwp * yieldFn(m.azimuthDeg, m.pitchDeg),
      excludedReason,
    });
  });

  return {
    productId: product.id,
    params: { productId: product.id, setbacks, mounting, includeFacetIds, minFacetAreaM2 },
    panels,
    perFacet,
    totals: {
      panelCount: panels.length,
      kwp: perFacet.reduce((s, f) => s + f.kwp, 0),
      annualKwh: perFacet.reduce((s, f) => s + f.annualKwh, 0),
      usableAreaM2: usableTotal,
    },
    production: { method: 'simple', assumptions: SIMPLE_PRODUCTION_ASSUMPTIONS },
  };
}

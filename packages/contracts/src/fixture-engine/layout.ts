// Mock layout engine — panel layout (docs/domain/roof-measurements.md §3.4) and `simple` production (§3.5).
// Used ONLY by the MSW mock when "recompute layout" is called with changed parameters. Fixtures themselves
// are built with @roofit/roof-geometry (tools/fixtures, CC-2); contracts cannot depend on roof-geometry
// (it depends on contracts), so this is a close approximation, not the production algorithm.
import type {
  EdgeType,
  FacetLayout,
  LayoutParams,
  PanelLayout,
  PlacedPanel,
  Product,
  RoofMeasurement,
  Setbacks,
} from '../generated/aliases';
import { distPointSegment, pointInPolygon, polygon, round, toLocal, type V2 } from './geo';

export const DEFAULT_SETBACKS: Setbacks = {
  eaveM: 0.3,
  ridgeM: 0.3,
  rakeM: 0.3,
  hipValleyM: 0.3,
  obstacleM: 0.3,
};

export function defaultLayoutParams(productId: string): LayoutParams {
  return {
    productId,
    setbacks: { ...DEFAULT_SETBACKS },
    mounting: 'along_slope',
    includeFacetIds: null,
    minFacetAreaM2: 4,
  };
}

// Same tables as @roofit/roof-geometry `simpleSpecificYield` (keep in sync; roof-geometry is the source).
const ORIENTATION_FACTORS: [number, number][] = [
  [0, 1.0],
  [45, 0.95],
  [90, 0.8],
  [135, 0.62],
  [180, 0.55],
];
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

/** kWh per kWp per year: 950 × orientation factor × pitch factor (flat facets ignore azimuth). */
export function specificYield(azimuthDeg: number, pitchDeg: number): number {
  const deviation = Math.abs(((azimuthDeg - 180 + 540) % 360) - 180);
  const orientation = pitchDeg < 5 ? 1 : interpolate(ORIENTATION_FACTORS, deviation);
  return 950 * orientation * interpolate(PITCH_FACTORS, pitchDeg);
}

const PRODUCTION_ASSUMPTIONS =
  'Lihtne hinnang (§3.5): 950 kWh/kWp lõunasuunal 30–40° kaldega, korrutatud suuna- ja kaldeteguriga ' +
  '[vaikimisi, ligikaudne]. Varjutust ja kadusid eraldi ei arvestata. Täpsem hinnang: PVGIS. ' +
  '(Mock: paigutus ümber arvutatud lähendiga.)';

function setbackFor(type: EdgeType, s: Setbacks): number {
  switch (type) {
    case 'eave':
      return s.eaveM;
    case 'ridge':
      return s.ridgeM;
    case 'hip':
    case 'valley':
      return s.hipValleyM;
    default:
      return s.rakeM;
  }
}

type Rect = [V2, V2, V2, V2];

function rectOk(
  rect: Rect,
  poly: V2[],
  segs: { a: V2; b: V2; setback: number }[],
  obstacles: { poly: V2[] }[],
  obstacleM: number,
): boolean {
  if (!rect.every((c) => pointInPolygon(c, poly))) return false;
  const [s0, t0] = rect[0];
  const [s1, t1] = rect[2];
  const inRect = (p: V2, pad = 0) => p[0] > s0 - pad && p[0] < s1 + pad && p[1] > t0 - pad && p[1] < t1 + pad;
  for (const { a, b, setback } of segs) {
    if (rect.some((c) => distPointSegment(c, a, b) < setback - 1e-9)) return false;
    if (inRect(a) || inRect(b)) return false;
  }
  for (const o of obstacles) {
    if (o.poly.some((p) => inRect(p, obstacleM))) return false;
    if (rect.some((c) => pointInPolygon(c, o.poly))) return false;
    for (let i = 0; i < o.poly.length; i++) {
      const a = o.poly[i]!;
      const b = o.poly[(i + 1) % o.poly.length]!;
      if (rect.some((c) => distPointSegment(c, a, b) < obstacleM - 1e-9)) return false;
    }
  }
  return true;
}

export function layoutPanels(
  m: Pick<RoofMeasurement, 'facets' | 'edges' | 'obstacles'>,
  product: Product,
  params: LayoutParams,
  meta: { id: string; createdAt: string },
): PanelLayout {
  const setbacks = params.setbacks;
  const minArea = params.minFacetAreaM2 ?? 4;
  const along = (params.mounting ?? 'along_slope') === 'along_slope';
  const w = along ? product.widthM : product.lengthM; // across the slope
  const h = along ? product.lengthM : product.widthM; // along the slope
  const panels: PlacedPanel[] = [];
  const perFacet: FacetLayout[] = [];

  for (const facet of m.facets) {
    const exclude = (reason: FacetLayout['excludedReason']) =>
      perFacet.push({
        facetId: facet.id,
        included: false,
        panelCount: 0,
        kwp: 0,
        annualKwh: 0,
        excludedReason: reason,
      });
    if (params.includeFacetIds && !params.includeFacetIds.includes(facet.id)) {
      exclude('EXCLUDED_BY_USER');
      continue;
    }
    if (!params.includeFacetIds) {
      if (['N', 'NE', 'NW'].includes(facet.orientation)) {
        exclude('NORTH_FACING');
        continue;
      }
      if (facet.pitchDeg > 60) {
        exclude('TOO_STEEP');
        continue;
      }
      if (facet.areaSlopedM2 < minArea) {
        exclude('TOO_SMALL');
        continue;
      }
    }

    // Facet frame: d = downslope (plan), u = across; t = up-slope distance on the roof surface.
    const az = (facet.azimuthDeg * Math.PI) / 180;
    const d: V2 = [Math.sin(az), Math.cos(az)];
    const u: V2 = [d[1], -d[0]];
    const cosP = Math.cos((facet.pitchDeg * Math.PI) / 180);
    const ring = facet.polygon.coordinates[0]!.slice(0, -1).map(toLocal);
    const origin = ring[0]!;
    const toST = (p: V2): V2 => {
      const x = p[0] - origin[0];
      const y = p[1] - origin[1];
      return [x * u[0] + y * u[1], -(x * d[0] + y * d[1]) / cosP];
    };
    const fromST = ([s, t]: V2): V2 => [
      origin[0] + s * u[0] - t * cosP * d[0],
      origin[1] + s * u[1] - t * cosP * d[1],
    ];
    const poly = ring.map(toST);
    const segs = ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      const edge = m.edges.find((e) => {
        if (!e.facetIds.includes(facet.id)) return false;
        const p = toLocal(e.line.coordinates[0]!);
        const q = toLocal(e.line.coordinates[e.line.coordinates.length - 1]!);
        const near = (x: V2, y: V2) => Math.hypot(x[0] - y[0], x[1] - y[1]) < 0.1;
        return (near(p, a) && near(q, b)) || (near(p, b) && near(q, a));
      });
      return { a: toST(a), b: toST(b), setback: setbackFor(edge?.type ?? 'rake', setbacks) };
    });
    const obstacles = m.obstacles
      .filter((o) => o.facetId === facet.id)
      .map((o) => ({ poly: o.polygon.coordinates[0]!.slice(0, -1).map(toLocal).map(toST) }));

    const ss = poly.map((p) => p[0]);
    const ts = poly.map((p) => p[1]);
    const [smin, smax, tmin, tmax] = [Math.min(...ss), Math.max(...ss), Math.min(...ts), Math.max(...ts)];
    let best: Rect[] = [];
    for (let oi = 0; oi < 10; oi++) {
      for (let oj = 0; oj < 10; oj++) {
        const found: Rect[] = [];
        for (let s0 = smin + (w * oi) / 10; s0 + w <= smax + 1e-9; s0 += w) {
          for (let t0 = tmin + (h * oj) / 10; t0 + h <= tmax + 1e-9; t0 += h) {
            const rect: Rect = [
              [s0, t0],
              [s0 + w, t0],
              [s0 + w, t0 + h],
              [s0, t0 + h],
            ];
            if (rectOk(rect, poly, segs, obstacles, setbacks.obstacleM)) found.push(rect);
          }
        }
        if (found.length > best.length) best = found;
      }
    }
    for (const rect of best) {
      panels.push({ id: `P${panels.length + 1}`, facetId: facet.id, polygon: polygon(rect.map(fromST)) });
    }
    const kwp = (best.length * product.powerWp) / 1000;
    perFacet.push({
      facetId: facet.id,
      included: true,
      panelCount: best.length,
      kwp: round(kwp),
      annualKwh: round(kwp * specificYield(facet.azimuthDeg, facet.pitchDeg), 1),
      excludedReason: null,
    });
  }

  const panelCount = panels.length;
  return {
    id: meta.id,
    createdAt: meta.createdAt,
    productId: product.id,
    params,
    panels,
    perFacet,
    totals: {
      panelCount,
      kwp: round((panelCount * product.powerWp) / 1000),
      annualKwh: round(
        perFacet.reduce((s, f) => s + f.annualKwh, 0),
        1,
      ),
      usableAreaM2: round(panelCount * w * h),
    },
    production: { method: 'simple', assumptions: PRODUCTION_ASSUMPTIONS },
  };
}

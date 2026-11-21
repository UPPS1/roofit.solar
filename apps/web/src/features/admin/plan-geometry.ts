// Display geometry for the admin roof views (FE-6). The API gives WGS84 [lon, lat]; for drawing we use a
// local metric plane around the building (x east, y north, metres). Accurate to well under 1 % across a
// house, which is plenty for a picture. Measurements themselves always come from the API, never from here.
import type { EdgeType, GeoJsonPolygon, RoofMeasurement } from '@roofit/contracts';

export type XY = [number, number];

const M_PER_DEG = 111_320;

export function localProjection(lon0: number, lat0: number) {
  const cos = Math.cos((lat0 * Math.PI) / 180);
  return (p: readonly number[]): XY => [
    ((p[0] ?? lon0) - lon0) * M_PER_DEG * cos,
    ((p[1] ?? lat0) - lat0) * M_PER_DEG,
  ];
}

export const outerRing = (polygon: GeoJsonPolygon): readonly (readonly number[])[] =>
  polygon.coordinates[0] ?? [];

/** True when every facet carries one height per ring vertex (CC-1), i.e. the 3D view can be drawn. */
export function hasVertexHeights(m: RoofMeasurement): boolean {
  return (
    m.facets.length > 0 &&
    m.facets.every((f) => (f.vertexHeightsM?.length ?? 0) === outerRing(f.polygon).length)
  );
}

/** Projection centred on the building footprint (falls back to the facets). */
export function measurementProjection(m: RoofMeasurement) {
  const ring = outerRing(m.building.footprint);
  const pts = ring.length ? ring : m.facets.flatMap((f) => outerRing(f.polygon));
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const p of pts) {
    const [lon = 0, lat = 0] = p;
    minLon = Math.min(minLon, lon);
    maxLon = Math.max(maxLon, lon);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
  return localProjection((minLon + maxLon) / 2, (minLat + maxLat) / 2);
}

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function bbox(points: readonly XY[]): Box {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const [x, y] of points) {
    box.minX = Math.min(box.minX, x);
    box.minY = Math.min(box.minY, y);
    box.maxX = Math.max(box.maxX, x);
    box.maxY = Math.max(box.maxY, y);
  }
  return box;
}

/** Area-weighted centroid of a closed ring; vertex average for degenerate rings. */
export function centroid(points: readonly XY[]): XY {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[i + 1]!;
    const f = x0 * y1 - x1 * y0;
    a += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  if (Math.abs(a) < 1e-9) {
    const n = Math.max(1, points.length);
    return [points.reduce((s, p) => s + p[0], 0) / n, points.reduce((s, p) => s + p[1], 0) / n];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

/**
 * Edge styles: colour **and** line pattern, so types stay apart for colour-blind users (FE-6.2).
 * Colours are design tokens (globals.css); width and dash are screen px (map lines use non-scaling-stroke).
 */
export const EDGE_STYLE: Record<EdgeType, { token: string; width: number; dash?: string }> = {
  ridge: { token: 'ink', width: 3 },
  hip: { token: 'ink', width: 2.2, dash: '1 4' },
  valley: { token: 'info', width: 2.6 },
  eave: { token: 'accent', width: 3.2 },
  rake: { token: 'ink', width: 1.8, dash: '7 4' },
  wall: { token: 'danger', width: 2.2, dash: '9 3 2 3' },
};

export const EDGE_ORDER: EdgeType[] = ['ridge', 'hip', 'valley', 'eave', 'rake', 'wall'];

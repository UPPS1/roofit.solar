// Display geometry for the roof views (admin FE-6, customer status page CC-4). The API gives WGS84 [lon, lat]; for drawing and the 3D
// point-to-point measuring tool we use a local metric plane around the building (x east, y north, metres)
// with WGS84 ellipsoid degree lengths: millimetre-level across a house. Roof figures in tables still come
// from the API (EPSG:3301), never from here.
import type { EdgeType, GeoJsonPolygon, RoofMeasurement } from '@roofit/contracts';

export type XY = [number, number];

/**
 * What the roof drawings need: facets (with vertex heights for 3D), edges and the building footprint.
 * A full admin `RoofMeasurement` fits, and so does the customer's `PublicRoofView` (CC-4).
 */
export type RoofShape = Pick<RoofMeasurement, 'facets' | 'edges'> & {
  building: Pick<RoofMeasurement['building'], 'footprint'>;
  /** Drawn as boxes on their facet in 3D (CC-9: the AI's obstacles too). */
  obstacles?: RoofMeasurement['obstacles'];
};

/** Metres per degree of latitude and longitude on the WGS84 ellipsoid at latitude `latDeg`. */
export function metresPerDegree(latDeg: number): { lat: number; lon: number } {
  const f = (latDeg * Math.PI) / 180;
  return {
    lat: 111_132.954 - 559.822 * Math.cos(2 * f) + 1.175 * Math.cos(4 * f),
    lon: 111_412.84 * Math.cos(f) - 93.5 * Math.cos(3 * f) + 0.118 * Math.cos(5 * f),
  };
}

export function localProjection(lon0: number, lat0: number) {
  const k = metresPerDegree(lat0);
  return (p: readonly number[]): XY => [((p[0] ?? lon0) - lon0) * k.lon, ((p[1] ?? lat0) - lat0) * k.lat];
}

export const outerRing = (polygon: GeoJsonPolygon): readonly (readonly number[])[] =>
  polygon.coordinates[0] ?? [];

/** True when every facet carries one height per ring vertex (CC-1), i.e. the 3D view can be drawn. */
export function hasVertexHeights(m: Pick<RoofMeasurement, 'facets'>): boolean {
  return (
    m.facets.length > 0 &&
    m.facets.every((f) => (f.vertexHeightsM?.length ?? 0) === outerRing(f.polygon).length)
  );
}

/** Lookup key for a [lon, lat] vertex shared between facets and edges. */
export const vertexKey = (p: readonly number[]) => `${(p[0] ?? 0).toFixed(8)},${(p[1] ?? 0).toFixed(8)}`;

/**
 * Height above ground of a vertex (CC-1 `vertexHeightsM`). The same plan position can belong to facets at
 * different heights (a low roof meeting a higher wall), so ask with the facets that own the edge; without
 * them the highest facet at that position wins.
 */
export function heightLookup(m: Pick<RoofMeasurement, 'facets'>) {
  const byFacet = new Map<string, Map<string, number>>();
  for (const f of m.facets) {
    const h = f.vertexHeightsM ?? [];
    const own = new Map<string, number>();
    outerRing(f.polygon).forEach((p, i) => own.set(vertexKey(p), h[i] ?? 0));
    byFacet.set(f.id, own);
  }
  return (p: readonly number[], facetIds: readonly string[] = []): number => {
    const key = vertexKey(p);
    for (const id of facetIds) {
      const h = byFacet.get(id)?.get(key);
      if (h !== undefined) return h;
    }
    let best: number | undefined;
    for (const own of byFacet.values()) {
      const h = own.get(key);
      if (h !== undefined) best = Math.max(best ?? -Infinity, h);
    }
    return best ?? 0;
  };
}

/** 3D world point as used by the 3D view: x east, y up, z south (metres). */
export type Vec3 = readonly [number, number, number];

/** Distance between two 3D points, plus its horizontal and vertical parts (point-to-point measuring). */
export function measureParts(a: Vec3, b: Vec3) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  return {
    total: Math.hypot(dx, dy, dz),
    horizontal: Math.hypot(dx, dz),
    vertical: Math.abs(dy),
  };
}

/** Projection centred on the building footprint (falls back to the facets). */
export function measurementProjection(m: RoofShape) {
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

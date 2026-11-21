// GeoJSON helpers: local rings (EPSG:3301, open, Vec3) ↔ API polygons (WGS84, closed rings).
import { toLocal, toWgs84 } from './projection';
import type { GeoJsonPolygon, Vec2, Vec3 } from './types';

/** Twice the signed plan-view area of an open ring. Positive = counter-clockwise (x east, y north). */
export function signedArea2(ring: ReadonlyArray<Vec2>): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum;
}

export function isCounterClockwise(ring: ReadonlyArray<Vec2>): boolean {
  return signedArea2(ring) > 0;
}

/** Returns the ring counter-clockwise in plan view (a reversed copy if it was clockwise). */
export function ensureCounterClockwise<T extends Vec2>(ring: ReadonlyArray<T>): T[] {
  return isCounterClockwise(ring) ? [...ring] : [...ring].reverse();
}

/** Drops a repeated closing vertex, if present. */
export function openRing<T extends Vec2>(ring: ReadonlyArray<T>): T[] {
  if (ring.length > 1) {
    const first = ring[0]!;
    const last = ring[ring.length - 1]!;
    if (first.x === last.x && first.y === last.y) return ring.slice(0, -1);
  }
  return [...ring];
}

/**
 * Local open ring → GeoJSON Polygon (WGS84, closed exterior ring, counter-clockwise per RFC 7946).
 * EPSG:3301 is conformal, so orientation is preserved by the projection.
 */
export function ringToGeoJson(ring: ReadonlyArray<Vec2>): GeoJsonPolygon {
  const open = ensureCounterClockwise(openRing(ring));
  if (open.length < 3) throw new RangeError(`polygon needs at least 3 vertices, got ${open.length}`);
  const coords = open.map(toWgs84);
  coords.push([...coords[0]!]);
  return { type: 'Polygon', coordinates: [coords] };
}

/** GeoJSON Polygon exterior ring → local open ring. Holes are ignored. `z` is set to `z` (default 0). */
export function geoJsonToRing(polygon: GeoJsonPolygon, z = 0): Vec3[] {
  const outer = polygon.coordinates[0];
  if (!outer || outer.length < 4)
    throw new RangeError('polygon exterior ring needs at least 4 positions (closed)');
  return openRing(outer.map((p) => ({ ...toLocal(p), z })));
}

/**
 * Facet ring → GeoJSON Polygon plus `vertexHeightsM` (contract CC-1): one height per position of the
 * closed exterior ring, same order and length (the closing position repeats the first height).
 */
export function facetToGeoJson(vertices: ReadonlyArray<Vec3>): {
  polygon: GeoJsonPolygon;
  vertexHeightsM: number[];
} {
  const open = ensureCounterClockwise(openRing(vertices));
  const polygon = ringToGeoJson(open);
  const vertexHeightsM = open.map((v) => v.z);
  vertexHeightsM.push(open[0]!.z);
  return { polygon, vertexHeightsM };
}

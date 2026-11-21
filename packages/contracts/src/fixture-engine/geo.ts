// Geometry helpers for the fixture engine. Calculations in EPSG:3301 (L-EST97), API output in WGS84 [lon, lat].
import proj4 from 'proj4';
import type { GeoJsonLineString, GeoJsonPolygon } from '../generated/aliases';

export const EPSG3301 =
  '+proj=lcc +lat_1=59.33333333333334 +lat_2=58 +lat_0=57.51755393055556 +lon_0=24 ' +
  '+x_0=500000 +y_0=6375000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs';

const transform = proj4('WGS84', EPSG3301);

export type V2 = readonly [number, number];
export type V3 = readonly [number, number, number];
type LonLat = [number, number];

export const round = (n: number, digits = 3): number => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

/** EPSG:3301 metres → WGS84 [lon, lat]. */
export function toLonLat(p: V2 | V3): LonLat {
  const [lon, lat] = transform.inverse([p[0], p[1]]);
  return [round(lon!, 8), round(lat!, 8)];
}

/** WGS84 [lon, lat] → EPSG:3301 metres. */
export function toLocal(pos: readonly number[]): [number, number] {
  const [x, y] = transform.forward([pos[0]!, pos[1]!]);
  return [x!, y!];
}

export function signedArea(pts: readonly V2[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

/** Ring as GeoJSON polygon (closed, WGS84). */
export function polygon(pts: readonly (V2 | V3)[]): GeoJsonPolygon {
  const ring = pts.map(toLonLat);
  ring.push(ring[0]!);
  return { type: 'Polygon', coordinates: [ring] };
}

export function lineString(a: V2 | V3, b: V2 | V3): GeoJsonLineString {
  return { type: 'LineString', coordinates: [toLonLat(a), toLonLat(b)] };
}

export function dist2(a: V2 | V3, b: V2 | V3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function dist3(a: V3, b: V3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function pointInPolygon(p: V2, poly: readonly V2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function distPointSegment(p: V2, a: V2, b: V2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Area of a ring in WGS84, computed in EPSG:3301. */
export function polygonAreaM2(geo: GeoJsonPolygon): number {
  const ring = geo.coordinates[0]!.slice(0, -1).map(toLocal);
  return Math.abs(signedArea(ring));
}

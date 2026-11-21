// Point/polygon maths for building candidates (BE-3.3).
// Distances are computed in EPSG:3301 metres (AGENTS.md rule 6), via @roofit/roof-geometry.
import { toLocal } from '@roofit/roof-geometry';
import type { GeoJsonPolygon } from '@roofit/contracts';

type Pt = { x: number; y: number };

/** GeoJSON [lon, lat] ring → EPSG:3301 metres. */
const ringToLocal = (ring: number[][]): Pt[] => ring.map((p) => toLocal([p[0]!, p[1]!]));

/** Ray casting on the outer ring; holes are ignored (building footprints have none). */
export function pointInRing(point: Pt, ring: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    const straddles = a.y > point.y !== b.y > point.y;
    if (straddles && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Shortest distance from a point to a segment, in metres. */
function distanceToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  // a degenerate segment is just a point
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq));
  const cx = a.x + t * dx;
  const cy = a.y + t * dy;
  return Math.hypot(p.x - cx, p.y - cy);
}

/** Distance from the point to the footprint in metres: 0 when the point is inside it. */
export function distanceToPolygonM(lat: number, lng: number, footprint: GeoJsonPolygon): number {
  const ring = ringToLocal(footprint.coordinates[0] as number[][]);
  const point = toLocal([lng, lat]);
  if (pointInRing(point, ring)) return 0;

  let best = Number.POSITIVE_INFINITY;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    best = Math.min(best, distanceToSegment(point, ring[i]!, ring[j]!));
  }
  return best;
}

export function containsPoint(lat: number, lng: number, footprint: GeoJsonPolygon): boolean {
  const ring = ringToLocal(footprint.coordinates[0] as number[][]);
  return pointInRing(toLocal([lng, lat]), ring);
}

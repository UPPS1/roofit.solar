import { describe, expect, it } from 'vitest';
import {
  ensureCounterClockwise,
  facetToGeoJson,
  geoJsonToRing,
  isCounterClockwise,
  openRing,
  ringToGeoJson,
  signedArea2,
  toLocal,
  type Vec3,
} from '../src/index';

// 10 × 8 m rectangle near Tartu, counter-clockwise from above.
const O = { x: 659000, y: 6473000 };
const RECT_CCW: Vec3[] = [
  { x: O.x, y: O.y, z: 3 },
  { x: O.x + 10, y: O.y, z: 3 },
  { x: O.x + 10, y: O.y + 8, z: 7.6 },
  { x: O.x, y: O.y + 8, z: 7.6 },
];

describe('ring orientation', () => {
  it('signedArea2 is twice the area, positive for counter-clockwise', () => {
    expect(signedArea2(RECT_CCW)).toBeCloseTo(160, 6);
    expect(isCounterClockwise(RECT_CCW)).toBe(true);
    expect(isCounterClockwise([...RECT_CCW].reverse())).toBe(false);
  });

  it('ensureCounterClockwise reverses clockwise rings only', () => {
    expect(ensureCounterClockwise(RECT_CCW)).toEqual(RECT_CCW);
    expect(ensureCounterClockwise([...RECT_CCW].reverse())).toEqual([...RECT_CCW].reverse().reverse());
  });

  it('openRing drops a repeated closing vertex', () => {
    expect(openRing([...RECT_CCW, RECT_CCW[0]!])).toEqual(RECT_CCW);
    expect(openRing(RECT_CCW)).toEqual(RECT_CCW);
  });
});

describe('ringToGeoJson / geoJsonToRing', () => {
  it('produces a closed, counter-clockwise WGS84 polygon', () => {
    const poly = ringToGeoJson([...RECT_CCW].reverse());
    const ring = poly.coordinates[0]!;
    expect(poly.type).toBe('Polygon');
    expect(ring).toHaveLength(5);
    expect(ring[4]).toEqual(ring[0]);
    const local = ring.slice(0, -1).map((p) => toLocal(p));
    expect(isCounterClockwise(local)).toBe(true);
  });

  it('round-trips a local ring with error < 1 mm', () => {
    const back = geoJsonToRing(ringToGeoJson(RECT_CCW));
    expect(back).toHaveLength(4);
    back.forEach((p, i) => {
      const q = RECT_CCW[i]!;
      expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeLessThan(0.001);
      expect(p.z).toBe(0);
    });
  });

  it('rejects degenerate polygons', () => {
    expect(() => ringToGeoJson(RECT_CCW.slice(0, 2))).toThrow(RangeError);
    expect(() =>
      geoJsonToRing({
        type: 'Polygon',
        coordinates: [
          [
            [24, 59],
            [24.1, 59],
            [24, 59],
          ],
        ],
      }),
    ).toThrow(RangeError);
  });
});

describe('facetToGeoJson (contract CC-1 vertexHeightsM)', () => {
  it('returns one height per closed-ring position, in ring order', () => {
    const { polygon, vertexHeightsM } = facetToGeoJson(RECT_CCW);
    expect(vertexHeightsM).toEqual([3, 3, 7.6, 7.6, 3]);
    expect(vertexHeightsM).toHaveLength(polygon.coordinates[0]!.length);
  });

  it('keeps heights attached to their vertices when the ring is reoriented', () => {
    const { polygon, vertexHeightsM } = facetToGeoJson([...RECT_CCW].reverse());
    const ring = polygon.coordinates[0]!;
    ring.forEach((p, i) => {
      const local = toLocal(p);
      const original = RECT_CCW.find((v) => Math.hypot(v.x - local.x, v.y - local.y) < 0.001)!;
      expect(vertexHeightsM[i]).toBe(original.z);
    });
  });
});

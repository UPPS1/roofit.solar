// Ground → image for an oblique photo from its four ground corners (ADR 0004, A1).
//
// A plane-to-plane homography: exact for points on the ground plane the corners lie on, so a wall's
// foot maps well and its top lands too low in the image (higher points are shifted away from the
// camera). Good enough to tell whether a wall is in the frame and how big it is. The camera pose (A2)
// replaces this for anything above the ground.
import type { GroundCorners, LonLat, ObliquePhoto } from './types';

export type Px = { x: number; y: number };
type Metres = { east: number; north: number };

const M_PER_DEG_LAT = 111_320;

/** Small-area equirectangular metres around `origin`: enough within one photo (a few km). */
export function localMetres(origin: LonLat): (p: LonLat) => Metres {
  const mLon = M_PER_DEG_LAT * Math.cos((origin[1] * Math.PI) / 180);
  return (p) => ({ east: (p[0] - origin[0]) * mLon, north: (p[1] - origin[1]) * M_PER_DEG_LAT });
}

/** Compass bearing from `a` to `b`, 0 = north, clockwise, 0–360. */
export function bearingDeg(a: Metres, b: Metres): number {
  const deg = (Math.atan2(b.east - a.east, b.north - a.north) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

/** Smallest angle between two compass directions, 0–180. */
export function angleBetween(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

/** Solves the 8 unknowns of a homography from 4 point pairs (Gaussian elimination, partial pivot). */
function solveHomography(src: Metres[], dst: Px[]): number[] | null {
  const a: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { east: x, north: y } = src[i]!;
    const { x: u, y: v } = dst[i]!;
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    a.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(a[r]![col]!) > Math.abs(a[pivot]![col]!)) pivot = r;
    if (Math.abs(a[pivot]![col]!) < 1e-12) return null;
    [a[col], a[pivot]] = [a[pivot]!, a[col]!];
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const f = a[r]![col]! / a[col]![col]!;
      for (let c = col; c < 9; c++) a[r]![c]! -= f * a[col]![c]!;
    }
  }
  return a.map((row, i) => row[8]! / row[i]!);
}

export type PhotoGeometry = {
  /** Full-resolution pixel of a ground point; null behind the camera's horizon. */
  toImage(p: LonLat): Px | null;
  /** Compass direction the camera looks (from the near edge to the far edge of the frame). */
  viewAzimuthDeg: number;
  /** Far edge length / near edge length on the ground: ~1 for a straight-down photo. */
  obliqueness: number;
};

export function photoGeometry(
  photo: Pick<ObliquePhoto, 'widthPx' | 'heightPx'> & { groundCorners: GroundCorners },
): PhotoGeometry | null {
  const c = photo.groundCorners;
  const origin: LonLat = [
    (c.topLeft[0] + c.topRight[0] + c.bottomRight[0] + c.bottomLeft[0]) / 4,
    (c.topLeft[1] + c.topRight[1] + c.bottomRight[1] + c.bottomLeft[1]) / 4,
  ];
  const m = localMetres(origin);
  const [tl, tr, br, bl] = [m(c.topLeft), m(c.topRight), m(c.bottomRight), m(c.bottomLeft)];
  const W = photo.widthPx;
  const H = photo.heightPx;
  const h = solveHomography(
    [tl, tr, br, bl],
    [
      { x: 0, y: 0 },
      { x: W, y: 0 },
      { x: W, y: H },
      { x: 0, y: H },
    ],
  );
  if (!h) return null;
  const mid = (a: Metres, b: Metres): Metres => ({
    east: (a.east + b.east) / 2,
    north: (a.north + b.north) / 2,
  });
  const len = (a: Metres, b: Metres) => Math.hypot(a.east - b.east, a.north - b.north);
  const near = len(bl, br);
  const far = len(tl, tr);
  if (near <= 0) return null;
  return {
    toImage(p) {
      const { east: x, north: y } = m(p);
      const w = h[6]! * x + h[7]! * y + 1;
      if (w <= 1e-9) return null;
      return { x: (h[0]! * x + h[1]! * y + h[2]!) / w, y: (h[3]! * x + h[4]! * y + h[5]!) / w };
    },
    viewAzimuthDeg: bearingDeg(mid(bl, br), mid(tl, tr)),
    obliqueness: far / near,
  };
}

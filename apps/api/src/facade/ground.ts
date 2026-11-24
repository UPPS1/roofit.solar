// CC-15: the ground's height at each wall from the airborne laser scan's ground points, so a house on
// a sloping plot stands in the ground the way it does on site (a basement shows on the low side, a
// door on the high side is at ground level). LOD2 gives every wall the same bottom.
import { toLocal } from '@roofit/roof-geometry';
import type { GroundPoint } from '../lidar/ground-points';
import type { FacadeAppearance, FacadeWall } from './types';

/** Points this far out from the wall line count (m): not under the eave, not the neighbour's lawn. */
const NEAR_M = 0.6;
const FAR_M = 4.5;
/** At least this many points, or the wall keeps no ground height. */
const MIN_POINTS = 8;

const median = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/**
 * Ground height above the model's zero for one wall: the median of the ground points in a strip
 * outside it (its middle 80 %, between NEAR_M and FAR_M out). Null with too few points.
 */
export function groundAtWall(
  wall: Pick<FacadeWall, 'start' | 'end' | 'facingDeg'>,
  points: readonly GroundPoint[],
) {
  const a = toLocal(wall.start);
  const b = toLocal(wall.end);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 0.5) return null;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  // outward normal from the wall's compass direction (0 = north, clockwise)
  const rad = (wall.facingDeg * Math.PI) / 180;
  const nx = Math.sin(rad);
  const ny = Math.cos(rad);
  const zs: number[] = [];
  for (const p of points) {
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const along = dx * ux + dy * uy;
    const out = dx * nx + dy * ny;
    if (along < 0.1 * len || along > 0.9 * len || out < NEAR_M || out > FAR_M) continue;
    zs.push(p.z);
  }
  return zs.length >= MIN_POINTS ? Math.round(median(zs) * 100) / 100 : null;
}

/**
 * The facade with `groundM` on every wall that has enough ground points around it. A photo shows a
 * wall from the ground in front of it, so the reader's heights are measured from there; the 3D
 * model measures from its zero (the building's lowest ground), so each wall's openings are fitted
 * into the visible part of the wall above its ground (`liftWall`). Without this a house on a slope gets its windows ~1.6 m too low on the high side
 * (Loode tn 3, docs/validation/facade-benchmark.md).
 */
export function withGround(appearance: FacadeAppearance, points: readonly GroundPoint[]): FacadeAppearance {
  if (points.length === 0) return appearance;
  return {
    ...appearance,
    walls: appearance.walls.map((w) => {
      const g = groundAtWall(w, points);
      return g === null ? w : liftWall(w, Math.max(0, g));
    }),
  };
}

/**
 * One wall standing on ground `groundM` above the model's zero. The reader measures a wall from the
 * ground in front of it up to the eave and reports fractions of that visible height; the model's wall
 * runs from its zero, so the visible part is the top `heightM - groundM` of it.
 */
export function liftWall(wall: FacadeWall, groundM: number): FacadeWall {
  const h = wall.heightM;
  if (!(h > 0) || groundM <= 0) return { ...wall, groundM };
  const g = Math.min(groundM, h * 0.8) / h;
  const r = (v: number) => Math.round(v * 10_000) / 10_000;
  return {
    ...wall,
    groundM,
    openings: wall.openings.map((o) =>
      o.gable ? o : { ...o, sill: r(g + o.sill * (1 - g)), height: r(o.height * (1 - g)) },
    ),
  };
}

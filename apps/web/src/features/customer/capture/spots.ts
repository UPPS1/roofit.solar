// FE-11.1: where the customer should stand (roadmap D1). One straight shot of each main wall, the
// corners in between for depth, and one close-up of the eave and gutters. At most `budget` spots,
// because a request takes at most 10 photos (CC-7).
import type { Position } from '@roofit/contracts';
import { bearingDeg, type PlanFrame, type PlanXY, type Wall } from './walls';

export type SpotKind = 'wall' | 'corner' | 'eave';

export type CaptureSpot = {
  /** `W1`… for walls (same as the wall id), `C1`… for corners, `E1` for the eave. */
  id: string;
  kind: SpotKind;
  /** 1… in walking order, clockwise around the house. */
  order: number;
  position: PlanXY;
  lonLat: Position;
  /** Where the camera should look, 0 = north, clockwise. */
  headingDeg: number;
  /** The walls in the picture (one, or two for a corner). */
  wallIds: string[];
  /** Outward direction of the photographed side (corner: between the two walls). */
  facingDeg: number;
  /** How far from the wall (corner: from the corner) to stand. */
  distanceM: number;
};

/** Horizontal field of view of a phone's main camera held sideways (landscape), about 65°. */
export const PHONE_HFOV_DEG = 65;
const MIN_DISTANCE_M = 4;
const MAX_DISTANCE_M = 25;
/** A wall shorter than this gets no straight shot of its own (a corner shot shows it). */
const MIN_WALL_SHOT_M = 2.5;
const MAX_WALL_SPOTS = 6;
/** A turn sharper than this between two walls is a corner worth a diagonal shot. */
const MIN_CORNER_TURN_DEG = 30;

/** Distance at which a wall of `lengthM` fits the frame, with a little margin. */
export function standOffM(lengthM: number, hfovDeg = PHONE_HFOV_DEG): number {
  const fit = (lengthM * 1.15) / (2 * Math.tan((hfovDeg * Math.PI) / 360));
  return Math.min(MAX_DISTANCE_M, Math.max(MIN_DISTANCE_M, fit));
}

const unit = (deg: number): PlanXY => ({
  x: Math.sin((deg * Math.PI) / 180),
  y: Math.cos((deg * Math.PI) / 180),
});
const add = (p: PlanXY, v: PlanXY, k: number): PlanXY => ({ x: p.x + v.x * k, y: p.y + v.y * k });

/** Bearing halfway between two bearings (the shorter way round). */
function midBearing(a: number, b: number): number {
  const ua = unit(a);
  const ub = unit(b);
  return bearingDeg(ua.x + ub.x, ua.y + ub.y);
}

/**
 * The capture plan for a set of walls (from `wallsOf`). Walls first by length (up to six), then
 * convex corners between the longest walls, then one eave close-up, all within `budget`.
 */
export function captureSpots(walls: Wall[], frame: PlanFrame, budget = 10): CaptureSpot[] {
  if (walls.length === 0 || budget <= 0) return [];
  const spots: Omit<CaptureSpot, 'order'>[] = [];

  const wallShots = walls
    .filter((w) => w.lengthM >= MIN_WALL_SHOT_M)
    .sort((p, q) => q.lengthM - p.lengthM)
    .slice(0, Math.min(MAX_WALL_SPOTS, budget));
  for (const w of wallShots) {
    const d = standOffM(w.lengthM);
    const position = add(w.mid, unit(w.facingDeg), d);
    spots.push({
      id: w.id,
      kind: 'wall',
      position,
      lonLat: frame.toLonLat(position),
      headingDeg: (w.facingDeg + 180) % 360,
      wallIds: [w.id],
      facingDeg: w.facingDeg,
      distanceM: d,
    });
  }

  // Convex corners: the wall turns right (clockwise ring) by a real angle.
  const corners = walls
    .map((w, i) => {
      const next = walls[(i + 1) % walls.length]!;
      const turn = ((next.facingDeg - w.facingDeg + 540) % 360) - 180; // + = turns clockwise
      return { w, next, turn, weight: Math.min(w.lengthM, next.lengthM) };
    })
    .filter((c) => c.turn >= MIN_CORNER_TURN_DEG)
    .sort((p, q) => q.weight - p.weight);
  const roomForCorners = Math.max(0, budget - spots.length - 1); // keep one for the eave
  for (const [k, c] of corners.slice(0, roomForCorners).entries()) {
    const facing = midBearing(c.w.facingDeg, c.next.facingDeg);
    const d = standOffM(Math.max(c.w.lengthM, c.next.lengthM) * 0.8);
    const position = add(c.w.b, unit(facing), d);
    spots.push({
      id: `C${k + 1}`,
      kind: 'corner',
      position,
      lonLat: frame.toLonLat(position),
      headingDeg: (facing + 180) % 360,
      wallIds: [c.w.id, c.next.id],
      facingDeg: facing,
      distanceM: d,
    });
  }

  if (spots.length < budget) {
    // The eave of the longest wall, from a few metres out, looking a little up.
    const w = wallShots[0] ?? walls[0]!;
    const position = add(w.mid, unit(w.facingDeg), MIN_DISTANCE_M);
    spots.push({
      id: 'E1',
      kind: 'eave',
      position,
      lonLat: frame.toLonLat(position),
      headingDeg: (w.facingDeg + 180) % 360,
      wallIds: [w.id],
      facingDeg: w.facingDeg,
      distanceM: MIN_DISTANCE_M,
    });
  }

  // Walking order: clockwise around the house (the plan centre is the origin), starting at the
  // first wall's shot. The eave close-up comes right after the straight shot of its wall.
  const angle = (p: PlanXY) => bearingDeg(p.x, p.y);
  const around = spots.filter((s) => s.kind !== 'eave');
  const first = around.find((s) => s.id === walls[0]!.id) ?? around[0]!;
  const startAngle = angle(first.position);
  around.sort(
    (p, q) => ((angle(p.position) - startAngle + 360) % 360) - ((angle(q.position) - startAngle + 360) % 360),
  );
  const eave = spots.find((s) => s.kind === 'eave');
  if (eave) {
    const at = around.findIndex((s) => s.kind === 'wall' && s.id === eave.wallIds[0]);
    around.splice(at < 0 ? around.length : at + 1, 0, eave);
  }
  return around.map((s, i) => ({ ...s, order: i + 1 }));
}

/** Signed turn from the camera's heading to the spot's, −180…180 (+ = turn right). */
export function headingOff(spot: CaptureSpot, headingDeg: number): number {
  return ((spot.headingDeg - headingDeg + 540) % 360) - 180;
}

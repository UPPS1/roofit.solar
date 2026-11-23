// FE-11.1: the walls a customer can photograph, from the building footprint (CC-10, roadmap D).
// The footprint ring is the wall line. Short jogs are merged into their neighbours, so a wall is
// what a person sees as one side of the house. Plan metres: x east, y north, around the centroid.
import type { Position } from '@roofit/contracts';

export type PlanXY = { x: number; y: number };

export type Wall = {
  /** `W1`… clockwise, starting from the main wall that faces closest to south. */
  id: string;
  a: PlanXY;
  b: PlanXY;
  /** The same ends in WGS84 [lon, lat] (CC-10 `RoofPhotoCapture.walls`). */
  line: [Position, Position];
  lengthM: number;
  /** Outward normal, 0 = north, clockwise. */
  facingDeg: number;
  mid: PlanXY;
};

/** Local plan frame around one point. Equirectangular: well under 1 cm error over a house. */
export type PlanFrame = {
  toPlan: (p: Position) => PlanXY;
  toLonLat: (p: PlanXY) => Position;
};

const M_PER_DEG_LAT = 111_320;

export function planFrame(origin: Position): PlanFrame {
  const lon0 = origin[0] ?? 0;
  const lat0 = origin[1] ?? 0;
  const mLon = M_PER_DEG_LAT * Math.cos((lat0 * Math.PI) / 180);
  return {
    toPlan: (p) => ({ x: ((p[0] ?? lon0) - lon0) * mLon, y: ((p[1] ?? lat0) - lat0) * M_PER_DEG_LAT }),
    toLonLat: ({ x, y }) => [lon0 + x / mLon, lat0 + y / M_PER_DEG_LAT],
  };
}

/** Compass bearing of a plan vector, 0 = north, clockwise, in [0, 360). */
export function bearingDeg(dx: number, dy: number): number {
  const deg = (Math.atan2(dx, dy) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

/** Smallest difference between two bearings, 0–180. */
export function angleDiff(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type Compass = (typeof COMPASS)[number];

export function compassOf(deg: number): Compass {
  return COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]!;
}

/** A jog shorter than this is not a wall of its own. */
const MIN_WALL_M = 1.2;
/** Neighbouring edges closer than this in direction are one wall. */
const COLLINEAR_DEG = 12;

type Edge = { a: PlanXY; b: PlanXY };

const len = (e: Edge) => Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);
const dir = (e: Edge) => bearingDeg(e.b.x - e.a.x, e.b.y - e.a.y);

function openRing(coords: Position[]): Position[] {
  const ring = coords.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first && last && ring.length > 1 && first[0] === last[0] && first[1] === last[1]) ring.pop();
  return ring;
}

/** Signed area in plan metres: positive = counter-clockwise. */
function signedArea(pts: PlanXY[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    s += p.x * q.y - q.x * p.y;
  }
  return s / 2;
}

function mergeEdges(edges: Edge[]): Edge[] {
  const list = edges.filter((e) => len(e) > 0.01);
  // 1) collinear neighbours become one edge
  // 2) a short jog is dropped: its neighbours are joined at the jog's midpoint
  for (let guard = 0; guard < 200 && list.length > 3; guard++) {
    let changed = false;
    for (let i = 0; i < list.length && list.length > 3; i++) {
      const e = list[i]!;
      const n = list[(i + 1) % list.length]!;
      if (Math.min(len(e), len(n)) > 0.01 && angleDiff(dir(e), dir(n)) < COLLINEAR_DEG) {
        const merged = { a: e.a, b: n.b };
        if (i + 1 < list.length) list.splice(i, 2, merged);
        else {
          list[0] = merged; // the last edge and the first one
          list.pop();
        }
        changed = true;
        break;
      }
    }
    if (changed) continue;
    const shortest = list.reduce((best, e, i) => (len(e) < len(list[best]!) ? i : best), 0);
    const s = list[shortest]!;
    if (len(s) >= MIN_WALL_M) break;
    const prev = (shortest - 1 + list.length) % list.length;
    const next = (shortest + 1) % list.length;
    const m = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 };
    list[prev] = { a: list[prev]!.a, b: m };
    list[next] = { a: m, b: list[next]!.b };
    list.splice(shortest, 1);
  }
  return list;
}

/**
 * Walls of a footprint polygon (GeoJSON [lon, lat], outer ring). The first wall is the main wall facing
 * closest to south (usually the garden or the street side people know); the rest follow clockwise.
 */
export function wallsOf(footprint: { coordinates: Position[][] }): { walls: Wall[]; frame: PlanFrame } {
  const ring = openRing(footprint.coordinates[0] ?? []);
  const n = ring.length || 1;
  const centre: Position = [
    ring.reduce((sum, p) => sum + (p[0] ?? 0), 0) / n,
    ring.reduce((sum, p) => sum + (p[1] ?? 0), 0) / n,
  ];
  const frame = planFrame(centre);
  if (ring.length < 3) return { walls: [], frame };
  let pts = ring.map(frame.toPlan);
  if (signedArea(pts) > 0) pts = pts.reverse(); // clockwise from here on
  const edges = mergeEdges(pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length]! })));

  // In a clockwise ring the outside is on the left of a→b: normal = (-dy, dx).
  const walls = edges.map((e) => {
    const dx = e.b.x - e.a.x;
    const dy = e.b.y - e.a.y;
    return {
      id: '',
      a: e.a,
      b: e.b,
      line: [frame.toLonLat(e.a), frame.toLonLat(e.b)] as [Position, Position],
      lengthM: Math.hypot(dx, dy),
      facingDeg: bearingDeg(-dy, dx),
      mid: { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 },
    };
  });
  // W1: of the main walls (at least 40% of the longest), the one facing closest to south
  const longest = Math.max(...walls.map((w) => w.lengthM));
  const start = walls.reduce((best, w, i) => {
    if (w.lengthM < 0.4 * longest) return best;
    const b = walls[best]!;
    const bOk = b.lengthM >= 0.4 * longest;
    return !bOk || angleDiff(w.facingDeg, 180) < angleDiff(b.facingDeg, 180) ? i : best;
  }, 0);
  const ordered = [...walls.slice(start), ...walls.slice(0, start)];
  return { walls: ordered.map((w, i) => ({ ...w, id: `W${i + 1}` })), frame };
}

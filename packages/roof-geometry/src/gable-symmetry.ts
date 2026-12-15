// Equal gable slopes (domain rule, roof-measurements.md §3.6): the two slopes of a gable are built the
// same length unless there is a signal they are not. LOD2 (from the airborne laser scan) often gives one
// slope a lower eave than the other — the plane runs out over a gutter, a wider overhang or a lower
// part next to it — so one rafter comes out longer (a test house: 8.7 m against 8.1 m, drawings: equal).
//
// A pair is two sloped facets on one ridge, falling to opposite sides at the same pitch. When their
// slope lengths differ a little (MIN_RATIO…MAX_RATIO), the longer one is cut back to the shorter one's
// eave height: same pitch, same ridge, its eave line moves up the slope. Larger differences are real
// (a saltbox, a veranda under a long slope) and stay. Hips and eaves shared with other facets stay too.
import type { RoofModel, Vec3 } from './types';

export const GABLE_SYMMETRY = {
  minPitchDeg: 10,
  /** Pitches further apart than this are two different slopes on purpose. */
  maxPitchDiffDeg: 3,
  /** Slope lengths closer than this are equal already… */
  minRatio: 1.03,
  /** …and further apart than this are a real asymmetry. */
  maxRatio: 1.15,
} as const;

export type GableChange = {
  /** The facet that was cut back, and its partner on the other side of the ridge. */
  facetId: string;
  partnerId: string;
  slopeBeforeM: number;
  slopeAfterM: number;
  /** How far its eave line moved up the slope, in plan (m). */
  shiftM: number;
};

type Plane = { pitch: number; down: { x: number; y: number }; maxZ: number; minZ: number };

const TOL = 0.05;
const same = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y) < TOL && Math.abs(a.z - b.z) < TOL;

function planeOf(vs: readonly Vec3[]): Plane | null {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < vs.length; i++) {
    const a = vs[i]!;
    const b = vs[(i + 1) % vs.length]!;
    nx += (a.y - b.y) * (a.z + b.z);
    ny += (a.z - b.z) * (a.x + b.x);
    nz += (a.x - b.x) * (a.y + b.y);
  }
  if (nz < 0) [nx, ny, nz] = [-nx, -ny, -nz];
  const h = Math.hypot(nx, ny);
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-9 || h < 1e-9) return null;
  return {
    pitch: (Math.atan2(h, nz) * 180) / Math.PI,
    // an upward normal leans toward where the plane falls
    down: { x: nx / h, y: ny / h },
    maxZ: Math.max(...vs.map((v) => v.z)),
    minZ: Math.min(...vs.map((v) => v.z)),
  };
}

const slopeLength = (p: Plane, ridgeZ: number) => (ridgeZ - p.minZ) / Math.sin((p.pitch * Math.PI) / 180);

/** The model with each near-equal gable pair made equal, and what changed. */
export function equalizeGables(model: RoofModel): { model: RoofModel; changes: GableChange[] } {
  const facets = model.facets.map((f) => ({ ...f, vertices: f.vertices.map((v) => ({ ...v })) }));
  let footprint = model.footprint.map((v) => ({ ...v }));
  const changes: GableChange[] = [];
  const touched = new Set<string>();
  const planes = facets.map((f) => planeOf(f.vertices));
  const rad = (d: number) => (d * Math.PI) / 180;

  for (let i = 0; i < facets.length; i++) {
    for (let j = i + 1; j < facets.length; j++) {
      const a = facets[i]!;
      const b = facets[j]!;
      const pa = planes[i];
      const pb = planes[j];
      if (!pa || !pb || touched.has(a.id) || touched.has(b.id)) continue;
      if (pa.pitch < GABLE_SYMMETRY.minPitchDeg || pb.pitch < GABLE_SYMMETRY.minPitchDeg) continue;
      if (Math.abs(pa.pitch - pb.pitch) > GABLE_SYMMETRY.maxPitchDiffDeg) continue;
      if (pa.down.x * pb.down.x + pa.down.y * pb.down.y > -Math.cos(rad(20))) continue;
      // a ridge: at least two shared vertices at the top of both
      const ridgeZ = Math.min(pa.maxZ, pb.maxZ);
      const ridge = a.vertices.filter(
        (v) => Math.abs(v.z - ridgeZ) < 0.1 && b.vertices.some((w) => same(v, w)),
      );
      if (ridge.length < 2) continue;
      const la = slopeLength(pa, ridgeZ);
      const lb = slopeLength(pb, ridgeZ);
      const ratio = Math.max(la, lb) / Math.min(la, lb);
      if (ratio <= GABLE_SYMMETRY.minRatio || ratio > GABLE_SYMMETRY.maxRatio) continue;
      const [long, plane, short, shortPlane] = la > lb ? [a, pa, b, pb] : [b, pb, a, pa];
      const target = shortPlane.minZ;
      const moving = long.vertices.filter((v) => v.z < target - 0.02);
      // only a plain gable eave: no other facet may use the corners that move
      const shared = moving.some((v) => facets.some((f) => f !== long && f.vertices.some((w) => same(v, w))));
      if (moving.length === 0 || shared) continue;
      const tan = Math.tan(rad(plane.pitch));
      let shiftM = 0;
      for (const v of long.vertices) {
        if (v.z >= target - 0.02) continue;
        const d = (target - v.z) / tan;
        shiftM = Math.max(shiftM, d);
        const old = { x: v.x, y: v.y };
        v.x -= plane.down.x * d;
        v.y -= plane.down.y * d;
        v.z = target;
        // the outline under the eave moves with it
        footprint = footprint.map((f) =>
          Math.hypot(f.x - old.x, f.y - old.y) < 0.3 ? { ...f, x: v.x, y: v.y } : f,
        );
      }
      touched.add(long.id).add(short.id);
      changes.push({
        facetId: long.id,
        partnerId: short.id,
        slopeBeforeM: Math.round(Math.max(la, lb) * 100) / 100,
        slopeAfterM: Math.round(Math.min(la, lb) * 100) / 100,
        shiftM: Math.round(shiftM * 100) / 100,
      });
    }
  }
  if (changes.length === 0) return { model, changes };
  return { model: { ...model, facets, footprint }, changes };
}

// CC-11: oblique_photos rows → the contract (ObliquePhoto, ObliquePhotoList).
//
// The camera pose stays on the server. What the admin view needs comes ready: the LOD2 roof drawn
// into the crop's pixels (`outline.rings`) and its corners (`outline.points`) to click on. The corner
// ids (`v1`, `v2`, …) come from the order of the roof's vertices, not from the pose, so the same
// corner keeps its id while the admin corrects the pose.
import type {
  ObliqueOutline,
  ObliquePhoto as ObliquePhotoDto,
  ObliquePhotoList,
  ObliquePose,
  ObliqueWall,
} from '@roofit/contracts';
import { projectPoint, refinePoseOnPoints, type Vec2, type Vec3 } from '@roofit/roof-geometry';
import type { FacadeWall } from '../../facade/types';
import type { FacetLike } from '../../facade/walls';
import type { StoredCrop, StoredWall } from '../../oblique/find';
import { roofRings, type StoredPose } from '../../oblique/pose';
import { OBLIQUE_ATTRIBUTION, obliqueCredit, type ObliqueDirection } from '../../providers/oblique';

export const LICENCE_URL = 'https://geoportaal.maaruum.ee/avaandmete-litsents';

/** The `pose` column, also after an admin correction. */
export type StoredPoseRow = StoredPose;

export type ObliqueRow = {
  id: string;
  sourceId: string;
  takenOn: string;
  direction: string;
  viewAzimuthDeg: number;
  flightAltitudeM: number;
  walls: unknown;
  crop: unknown;
  pose: unknown;
  fetchedAt: Date;
};

export type RoofCorner = { id: string; world: Vec3 };

const round1 = (v: number) => Math.round(v * 10) / 10;
const key = (p: Vec3) => `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`;

/** The roof's rings and its distinct corners (`v1`, `v2`, … in ring order) in the pose's world frame. */
export function roofCorners(
  facets: readonly FacetLike[],
  origin: Vec2,
): { rings: Vec3[][]; corners: RoofCorner[] } {
  const rings = roofRings(facets, origin);
  const corners: RoofCorner[] = [];
  const seen = new Set<string>();
  for (const ring of rings)
    for (const p of ring) {
      const k = key(p);
      if (seen.has(k)) continue;
      seen.add(k);
      corners.push({ id: `v${corners.length + 1}`, world: p });
    }
  return { rings, corners };
}

/** Frame pixel → crop pixel. */
export const toCrop = (crop: StoredCrop, p: Vec2): Vec2 => ({
  x: (p.x - crop.x) * crop.scale,
  y: (p.y - crop.y) * crop.scale,
});

/** Crop pixel → frame pixel. */
export const fromCrop = (crop: StoredCrop, p: Vec2): Vec2 => ({
  x: p.x / crop.scale + crop.x,
  y: p.y / crop.scale + crop.y,
});

export function outlineOf(pose: StoredPose, crop: StoredCrop, facets: readonly FacetLike[]): ObliqueOutline {
  const { rings, corners } = roofCorners(facets, pose.origin);
  const project = (p: Vec3) => {
    const q = projectPoint(pose, p);
    if (!q) return null;
    const c = toCrop(crop, q);
    return { x: round1(c.x), y: round1(c.y) };
  };
  return {
    rings: rings.flatMap((ring) => {
      const pts = ring.map(project);
      return pts.every((p) => p !== null) ? [pts.map((p) => [p!.x, p!.y])] : [];
    }),
    points: corners.flatMap((c) => {
      const p = project(c.world);
      return p ? [{ id: c.id, ...p }] : [];
    }),
  };
}

function poseDto(pose: StoredPoseRow): ObliquePose {
  return {
    source: pose.source,
    focalPx: Math.round(pose.focalPx),
    ...(pose.rmsPx !== undefined ? { rmsPx: round1(pose.rmsPx) } : {}),
    ...(pose.source !== 'admin' && pose.edgeCostAfter !== undefined
      ? {
          edgeDistancePx:
            pose.source === 'edges' ? pose.edgeCostAfter : (pose.edgeCostBefore ?? pose.edgeCostAfter),
        }
      : {}),
  };
}

export function toObliquePhoto(row: ObliqueRow, facets: readonly FacetLike[]): ObliquePhotoDto {
  const crop = row.crop as StoredCrop | null;
  const pose = row.pose as StoredPoseRow | null;
  return {
    id: row.id,
    sourceId: row.sourceId,
    takenOn: row.takenOn,
    credit: obliqueCredit(row),
    direction: row.direction as ObliqueDirection,
    viewAzimuthDeg: ((row.viewAzimuthDeg % 360) + 360) % 360,
    flightAltitudeM: row.flightAltitudeM,
    walls: ((row.walls ?? []) as StoredWall[]).map((w) => ({
      wallId: w.wallId,
      rank: w.rank,
      viewAngleDeg: w.viewAngleDeg,
      warnings: w.warnings,
    })),
    crop: crop
      ? { widthPx: Math.round(crop.width * crop.scale), heightPx: Math.round(crop.height * crop.scale) }
      : null,
    pose: pose ? poseDto(pose) : null,
    outline: pose && crop && facets.length > 0 ? outlineOf(pose, crop, facets) : null,
  };
}

/** The list: walls (with their line from the measurement) and photos, best first per wall. */
export function toObliqueList(
  rows: readonly ObliqueRow[],
  facets: readonly FacetLike[],
  walls: readonly FacadeWall[],
): ObliquePhotoList {
  const photos = rows.map((r) => toObliquePhoto(r, facets));
  const byWall = new Map<string, { id: string; rank: number }[]>();
  for (const p of photos)
    for (const w of p.walls)
      byWall.set(w.wallId, [...(byWall.get(w.wallId) ?? []), { id: p.id, rank: w.rank }]);
  const lines = new Map(walls.map((w) => [w.id, w]));
  const wallDtos: ObliqueWall[] = [...byWall.entries()].flatMap(([id, list]) => {
    const wall = lines.get(id);
    // a wall the newest measurement no longer has: the photos stay, the wall line cannot be drawn
    if (!wall) return [];
    return [
      {
        id,
        facingDeg: wall.facingDeg,
        line: { type: 'LineString' as const, coordinates: [wall.start, wall.end] },
        photoIds: list.sort((a, b) => a.rank - b.rank).map((x) => x.id),
      },
    ];
  });
  const fetched = rows.map((r) => r.fetchedAt.getTime());
  return {
    fetchedAt: fetched.length > 0 ? new Date(Math.min(...fetched)).toISOString() : null,
    attribution: OBLIQUE_ATTRIBUTION,
    licenceUrl: LICENCE_URL,
    walls: wallDtos.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })),
    items: photos,
  };
}

export type PoseClick = { pointId: string; x: number; y: number };

/**
 * The admin's correction (CC-11): roof corners clicked where they really are in the crop → the pose
 * fitted to them (PnP; from six clicks on, the focal length too). Unknown or repeated corners are
 * field errors.
 */
export function correctedPose(
  pose: StoredPose,
  crop: StoredCrop,
  facets: readonly FacetLike[],
  points: readonly PoseClick[],
): { pose: StoredPose } | { errors: { field: string; message: string }[] } {
  const corners = new Map(roofCorners(facets, pose.origin).corners.map((c) => [c.id, c.world]));
  const errors: { field: string; message: string }[] = [];
  points.forEach((p, i) => {
    if (!corners.has(p.pointId))
      errors.push({ field: `points[${i}].pointId`, message: 'Tundmatu katusenurk' });
  });
  if (new Set(points.map((p) => p.pointId)).size !== points.length) {
    errors.push({ field: 'points', message: 'Iga katusenurk ainult üks kord' });
  }
  if (errors.length > 0) return { errors };
  const pairs = points.map((p) => ({ world: corners.get(p.pointId)!, image: fromCrop(crop, p) }));
  const fitted = refinePoseOnPoints(pose, pairs);
  return {
    pose: {
      ...fitted.pose,
      origin: pose.origin,
      source: 'admin',
      // the fit's error in crop pixels, like the clicks
      rmsPx: fitted.rmsPx * crop.scale,
    },
  };
}

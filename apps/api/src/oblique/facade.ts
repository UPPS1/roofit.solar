// Roadmap A3 (ADR 0004 §4): the request's oblique house crops as photos for the facade reader.
//
// With the camera pose the LOD2 walls project onto the crop: foot at the ground (z = 0), top at the
// eave (`heightM`). Those four corners are the `WallQuad` the reader and `rectifyWall` need, so the
// model only marks the windows and doors. A pose the admin corrected or the roof edges confirmed is
// trusted; a pose from Fotoladu's corners alone (3–8 m off) is only a fallback for the model's own.
import { projectPoint, toLocal, type Vec3 } from '@roofit/roof-geometry';
import type { Db, DbConnection } from '../db';
import { isUsableQuad, MIN_OBLIQUE_QUAD_AREA_PX, type WallQuad } from '../facade/rectify';
import type { FacadeWall } from '../facade/types';
import { toCrop } from '../modules/oblique/mapper';
import type { GroundCorners } from '../providers/oblique';
import type { PhotoStorage } from '../storage/photo-storage';
import { obliqueNote } from './agent';
import { CROPS_PER_REQUEST, type StoredCrop, type StoredWall } from './find';
import type { StoredPose } from './pose';

export type ObliqueFacadeImage = {
  sourceId: string;
  jpeg: Buffer;
  /** For the prompt: what the photo is (no address, no coordinates). */
  note: string;
  /** Wall corners on the crop, by wall id. */
  knownQuads: Record<string, WallQuad>;
  /** The pose was corrected by staff or fitted on the roof edges. */
  trust: boolean;
};

const MARGIN = 0.04;

/** The walls' corners on the crop (crop pixels); only walls fully in the crop and seen as a face. */
export function wallQuadsOnCrop(
  pose: StoredPose,
  crop: StoredCrop,
  walls: readonly FacadeWall[],
  only?: ReadonlySet<string>,
): Record<string, WallQuad> {
  const width = crop.width * crop.scale;
  const height = crop.height * crop.scale;
  const local = (p: [number, number], z: number): Vec3 => {
    const l = toLocal(p);
    return { x: l.x - pose.origin.x, y: l.y - pose.origin.y, z };
  };
  const inside = (p: { x: number; y: number }) =>
    p.x >= -width * MARGIN &&
    p.y >= -height * MARGIN &&
    p.x <= width * (1 + MARGIN) &&
    p.y <= height * (1 + MARGIN);
  const out: Record<string, WallQuad> = {};
  for (const wall of walls) {
    if (only && !only.has(wall.id)) continue;
    const corners = [
      local(wall.start, 0),
      local(wall.end, 0),
      local(wall.end, wall.heightM),
      local(wall.start, wall.heightM),
    ].map((p) => {
      const q = projectPoint(pose, p);
      return q ? toCrop(crop, q) : null;
    });
    if (corners.some((c) => c === null)) continue;
    const [groundLeft, groundRight, eaveRight, eaveLeft] = corners as { x: number; y: number }[];
    const quad: WallQuad = {
      groundLeft: groundLeft!,
      groundRight: groundRight!,
      eaveRight: eaveRight!,
      eaveLeft: eaveLeft!,
    };
    if (!isUsableQuad(quad, MIN_OBLIQUE_QUAD_AREA_PX) || !Object.values(quad).every(inside)) continue;
    out[wall.id] = quad;
  }
  return out;
}

/** The house crops with a pose, best first, each with the corners of the walls it shows. */
export async function obliqueFacadeImages(
  db: Db | DbConnection,
  storage: PhotoStorage,
  requestId: string,
  walls: readonly FacadeWall[],
  limit = CROPS_PER_REQUEST,
): Promise<ObliqueFacadeImage[]> {
  const rows = await db.obliquePhoto.findMany({ where: { requestId }, orderBy: { takenOn: 'desc' } });
  const out: ObliqueFacadeImage[] = [];
  for (const row of rows) {
    if (out.length >= limit) break;
    const crop = row.crop as StoredCrop | null;
    const pose = row.pose as StoredPose | null;
    if (!crop || !pose) continue;
    const shown = new Set((row.walls as unknown as StoredWall[]).map((w) => w.wallId));
    const knownQuads = wallQuadsOnCrop(pose, crop, walls, shown);
    if (Object.keys(knownQuads).length === 0) continue;
    const jpeg = await storage.get(crop.storageKey);
    if (!jpeg) continue;
    out.push({
      sourceId: row.sourceId,
      jpeg,
      note: `Maa- ja Ruumiamet oblique aerial photo, ${obliqueNote({
        ...row,
        groundCorners: row.groundCorners as unknown as GroundCorners,
        crop,
        walls: row.walls as unknown as StoredWall[],
      })}`,
      knownQuads,
      trust: pose.source === 'admin' || pose.source === 'edges',
    });
  }
  return out;
}

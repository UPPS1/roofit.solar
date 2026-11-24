// Roadmap A2: the camera pose of an oblique photo, for the house crops (ADR 0004 §3).
//
// 1. From Fotoladu's ground corners (roof-geometry `poseFromGroundCorners`).
// 2. Refined on the crop: the LOD2 roof edges are moved onto the edges in the photo
//    (`refinePoseOnEdges`). The refined pose is kept only when it fits clearly better; otherwise
//    the corner pose stays, marked as such.
// World frame: EPSG:3301 metres minus `origin`, z = height above the house's ground.
import {
  focalOf,
  poseAtHeight,
  poseFromGroundCorners,
  projectPoint,
  refinePoseOnEdges,
  toLocal,
  visibleRoofSegments,
  type CameraPose,
  type GrayImage,
  type Vec2,
  type Vec3,
} from '@roofit/roof-geometry';
import sharp from 'sharp';
import type { FacetLike } from '../facade/walls';
import type { GroundCorners, ObliquePhoto, PixelBox } from '../providers/oblique';

/** The `pose` column. */
export type StoredPose = CameraPose & {
  /** EPSG:3301 point the world frame starts from */
  origin: Vec2;
  /**
   * `corners` = Fotoladu's ground corners only; `edges` = refined on the roof edges of the crop;
   * `search` = the corners were far off, the house was found on a wide crop (CC-14) and the edge
   * refinement did not improve on that; `admin` = fitted to the staff's clicks (CC-11)
   */
  source: 'corners' | 'edges' | 'search' | 'admin';
  /** CC-14: how far the house was from where the corners put it (full-frame pixels), when searched */
  searchShiftPx?: number;
  /** `admin`: the fit's RMS error in crop pixels */
  rmsPx?: number;
  /** mean distance (crop pixels, truncated at 8) from the projected roof edges to photo edges */
  edgeCostBefore?: number;
  edgeCostAfter?: number;
  /** how far the refinement moved the camera (m) */
  shiftM?: number;
};

/** Accept the edge refinement only when it brings the edges at least this much closer… */
const MIN_IMPROVEMENT = 0.7;
/** …and does not move the camera further than Fotoladu's corners are off (a few metres). */
const MAX_SHIFT_M = 5;

/** Frames of one camera (and lens): same folder camera, same size, same file-name direction. */
export const cameraKey = (p: Pick<ObliquePhoto, 'folder' | 'widthPx' | 'heightPx' | 'direction'>) =>
  `${p.folder.split('/')[1] ?? ''}|${p.widthPx}x${p.heightPx}|${p.direction}`;

/**
 * The focal length of every camera in a Fotoladu list: the median of its frames' fits (A2). One
 * frame's corners give 16 000–29 000 px for an a7r3 (median 18 800); the median is steady. Cameras
 * with fewer than three frames get none (each frame then fits its own).
 */
export function focalsByCamera(photos: readonly ObliquePhoto[]): Map<string, number> {
  const groups = new Map<string, ObliquePhoto[]>();
  for (const p of photos) {
    if (!p.groundCorners || !p.positionChecked) continue;
    const k = cameraKey(p);
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const out = new Map<string, number>();
  for (const [k, frames] of groups) {
    if (frames.length < 3) continue;
    // the focal length does not depend on where the frame is: any origin will do
    const origin = toLocal(frames[0]!.groundCorners!.topLeft);
    const local = (c: [number, number]) => {
      const l = toLocal(c);
      return { x: l.x - origin.x, y: l.y - origin.y };
    };
    const f = focalOf(
      frames.map((p) => ({
        corners: {
          topLeft: local(p.groundCorners!.topLeft),
          topRight: local(p.groundCorners!.topRight),
          bottomRight: local(p.groundCorners!.bottomRight),
          bottomLeft: local(p.groundCorners!.bottomLeft),
        },
        widthPx: p.widthPx,
        heightPx: p.heightPx,
      })),
    );
    if (f !== null) out.set(k, f);
  }
  return out;
}

/**
 * Roof facets as world rings: EPSG:3301 − origin, z = height above the house's ground. Fotoladu's
 * ground corners lie on the local ground (checked on 5 houses 7–54 m above sea level: the ground
 * that fit the photo best was 0 ± 18 m, not their height above sea level).
 */
export function roofRings(facets: readonly FacetLike[], origin: Vec2): Vec3[][] {
  return facets.flatMap((f) => {
    const ring = f.polygon?.coordinates?.[0] ?? [];
    const heights = f.vertexHeightsM ?? [];
    const pts = ring.flatMap((p, i) => {
      if (typeof p[0] !== 'number' || typeof p[1] !== 'number') return [];
      const l = toLocal([p[0], p[1]]);
      return [{ x: l.x - origin.x, y: l.y - origin.y, z: heights[i] ?? 0 }];
    });
    // GeoJSON rings repeat the first point
    if (pts.length > 1) {
      const a = pts[0]!;
      const b = pts[pts.length - 1]!;
      if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 1e-6) pts.pop();
    }
    return pts.length >= 3 ? [pts] : [];
  });
}

/** EPSG:3301 centre of the facets: the world origin for this house. */
export function originOf(facets: readonly FacetLike[]): Vec2 {
  const pts = facets.flatMap((f) =>
    (f.polygon?.coordinates?.[0] ?? []).flatMap((p) =>
      typeof p[0] === 'number' && typeof p[1] === 'number' ? [toLocal([p[0], p[1]])] : [],
    ),
  );
  return {
    x: pts.reduce((s, p) => s + p.x, 0) / Math.max(1, pts.length),
    y: pts.reduce((s, p) => s + p.y, 0) / Math.max(1, pts.length),
  };
}

export function cornerPose(
  corners: GroundCorners,
  widthPx: number,
  heightPx: number,
  origin: Vec2,
  opts: { focalPx?: number | undefined; cameraHeightM?: number | undefined } = {},
): CameraPose | null {
  const local = (p: [number, number]) => {
    const l = toLocal(p);
    return { x: l.x - origin.x, y: l.y - origin.y };
  };
  const ground = {
    topLeft: local(corners.topLeft),
    topRight: local(corners.topRight),
    bottomRight: local(corners.bottomRight),
    bottomLeft: local(corners.bottomLeft),
  };
  if (opts.cameraHeightM !== undefined && opts.cameraHeightM > 50) {
    const pose = poseAtHeight(ground, widthPx, heightPx, opts.cameraHeightM);
    if (pose) return pose;
  }
  return poseFromGroundCorners(ground, widthPx, heightPx, opts.focalPx);
}

export async function grayOf(jpeg: Buffer): Promise<GrayImage> {
  const { data, info } = await sharp(jpeg).greyscale().raw().toBuffer({ resolveWithObject: true });
  return {
    width: info.width,
    height: info.height,
    data: new Uint8Array(data.buffer, data.byteOffset, data.length),
  };
}

/** Pose for a crop: from the corners, refined on the crop's roof edges when that clearly fits better. */
export async function poseForCrop(args: {
  corners: GroundCorners;
  widthPx: number;
  heightPx: number;
  facets: readonly FacetLike[];
  crop: { jpeg: Buffer; box: PixelBox; scale: number };
  /** The camera's focal length (`focalsByCamera`); without it the frame fits its own. */
  focalPx?: number | undefined;
  /**
   * The camera's height above the house's ground: Fotoladu's flight height minus the ground's
   * height above sea level. When known it sets the focal length (`poseAtHeight`).
   */
  cameraHeightM?: number | undefined;
  /** The world frame's origin (EPSG:3301); default the facets' centre (a house given by walls only). */
  origin?: Vec2 | undefined;
  /** CLI check: also return the edge-refined pose when it was not kept (not stored). */
  keepCandidate?: boolean;
  /** CC-14: start from this pose (the corner pose moved onto the house found by the search). */
  start?: { pose: CameraPose; shiftPx: number };
}): Promise<(StoredPose & { candidate?: CameraPose }) | null> {
  const origin = args.origin ?? originOf(args.facets);
  const start =
    args.start?.pose ??
    cornerPose(args.corners, args.widthPx, args.heightPx, origin, {
      focalPx: args.focalPx,
      cameraHeightM: args.cameraHeightM,
    });
  if (!start) return null;
  const searched = args.start ? { searchShiftPx: Math.round(args.start.shiftPx) } : {};
  const fallback = args.start ? ('search' as const) : ('corners' as const);
  const rings = roofRings(args.facets, origin);
  const segments = visibleRoofSegments(rings, start);
  if (segments.length === 0) return { ...start, origin, source: fallback, ...searched };
  const image = await grayOf(args.crop.jpeg);
  const view = { originX: args.crop.box.x, originY: args.crop.box.y, scale: args.crop.scale };
  const r = refinePoseOnEdges(start, segments, image, view);
  const better = r.costAfter < r.costBefore * MIN_IMPROVEMENT && r.shiftM <= MAX_SHIFT_M;
  return {
    ...(better ? r.pose : start),
    origin,
    source: better ? 'edges' : fallback,
    ...searched,
    edgeCostBefore: Math.round(r.costBefore * 100) / 100,
    edgeCostAfter: Math.round(r.costAfter * 100) / 100,
    shiftM: Math.round(r.shiftM * 100) / 100,
    ...(args.keepCandidate && !better ? { candidate: r.pose } : {}),
  };
}

/**
 * A PNG of the crop with the roof drawn on it: yellow = the corner pose, red = the stored pose.
 * For checking the pose by eye (CLI `--overlay`).
 */
export async function overlayPng(args: {
  crop: { jpeg: Buffer; box: PixelBox; scale: number };
  facets: readonly FacetLike[];
  corners: GroundCorners;
  widthPx: number;
  heightPx: number;
  pose: StoredPose;
  focalPx?: number | undefined;
  cameraHeightM?: number | undefined;
  /** drawn in blue: an edge-refined pose that was not kept */
  candidate?: CameraPose | undefined;
}): Promise<Buffer> {
  const { crop } = args;
  const meta = await sharp(crop.jpeg).metadata();
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  const rings = roofRings(args.facets, args.pose.origin);
  const toCrop = (p: Vec2) =>
    `${((p.x - crop.box.x) * crop.scale).toFixed(1)},${((p.y - crop.box.y) * crop.scale).toFixed(1)}`;
  const draw = (pose: CameraPose | null, colour: string, width: number) =>
    pose
      ? rings
          .map((ring) => {
            const pts = ring.map((p) => projectPoint(pose, p));
            if (pts.some((p) => p === null)) return '';
            return `<polygon points="${(pts as Vec2[]).map(toCrop).join(' ')}" fill="none" stroke="${colour}" stroke-width="${width}"/>`;
          })
          .join('')
      : '';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
    draw(
      cornerPose(args.corners, args.widthPx, args.heightPx, args.pose.origin, {
        focalPx: args.focalPx,
        cameraHeightM: args.cameraHeightM,
      }),
      '#ffd400',
      1.5,
    ) +
    draw(args.candidate ?? null, '#20a0ff', 1.5) +
    draw(args.pose, '#ff2020', 2) +
    '</svg>';
  return sharp(crop.jpeg)
    .composite([{ input: Buffer.from(svg) }])
    .png()
    .toBuffer();
}

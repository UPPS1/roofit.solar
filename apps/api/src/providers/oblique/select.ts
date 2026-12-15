// Which oblique photos show which wall (ADR 0004 §2, A1).
//
// A photo can show a wall when:
//   1. Fotoladu has its ground corners and marks the position as checked (2017 on);
//   2. it is oblique (not a straight-down frame);
//   3. the camera looks at the wall's outer side: the wall faces back towards the camera within
//      MAX_VIEW_ANGLE_DEG;
//   4. the wall's foot is in the frame with a margin, and there is room above it for the wall.
// The rest is ranking: facing the camera, newer, bigger in the image. A photo older than the model
// is kept but ranked last with a warning: the house may not be there yet (a new house can be an empty
// plot on the 2023 and 2024 photos).
import { angleBetween, photoGeometry, type PhotoGeometry, type Px } from './geometry';
import type { LonLat, ObliquePhoto } from './types';

export type WallLike = {
  id: string;
  start: LonLat;
  end: LonLat;
  /** Outward compass direction, 0 = north, clockwise. */
  facingDeg: number;
};

export const MAX_VIEW_ANGLE_DEG = 60;
/** Far / near edge of the frame on the ground. Straight-down frames are ~1.0, K1/K2 ~1.3. */
export const MIN_OBLIQUENESS = 1.1;
/** Wall foot must be this far (fraction of the image) inside every edge. */
export const FRAME_MARGIN = 0.03;
/** Room above the foot for the wall: the foot may not be in the top part of the image. */
export const HEADROOM = 0.1;

export type ObliqueWarning = 'OLDER_THAN_MODEL';

export type WallCandidate = {
  photoId: string;
  /** 0–1, higher is better; candidates with warnings come after all without. */
  score: number;
  /** Between the wall's outward direction and the direction back to the camera. */
  viewAngleDeg: number;
  /** Wall foot in full-resolution pixels. */
  foot: [Px, Px];
  /** Length of the wall foot in the image, full-resolution pixels. */
  footPx: number;
  warnings: ObliqueWarning[];
};

export type WallChoice = {
  wallId: string;
  facingDeg: number;
  candidates: WallCandidate[];
};

export type ChooseOptions = {
  /** Year of the building model (laser scan); an older photo may not show the house. */
  modelYear?: number | null;
  /** For the recency score. */
  today?: Date;
  /** Candidates kept per wall. */
  perWall?: number;
};

const ageYears = (takenOn: string, today: Date) =>
  Math.max(0, (today.getTime() - Date.parse(`${takenOn}T12:00:00Z`)) / (365.25 * 24 * 3600 * 1000));

function inFrame(p: Px, photo: Pick<ObliquePhoto, 'widthPx' | 'heightPx'>): boolean {
  const mx = FRAME_MARGIN * photo.widthPx;
  const my = FRAME_MARGIN * photo.heightPx;
  return (
    p.x >= mx &&
    p.x <= photo.widthPx - mx &&
    p.y >= Math.max(my, HEADROOM * photo.heightPx) &&
    p.y <= photo.heightPx - my
  );
}

const cosNorm = (deg: number) => {
  const lo = Math.cos((MAX_VIEW_ANGLE_DEG * Math.PI) / 180);
  return (Math.cos((deg * Math.PI) / 180) - lo) / (1 - lo);
};

function candidate(
  wall: WallLike,
  photo: ObliquePhoto,
  geometry: PhotoGeometry,
  opts: Required<Pick<ChooseOptions, 'today'>> & ChooseOptions,
): WallCandidate | null {
  const towardsCamera = (geometry.viewAzimuthDeg + 180) % 360;
  const viewAngleDeg = angleBetween(wall.facingDeg, towardsCamera);
  if (viewAngleDeg > MAX_VIEW_ANGLE_DEG) return null;
  const a = geometry.toImage(wall.start);
  const b = geometry.toImage(wall.end);
  if (!a || !b || !inFrame(a, photo) || !inFrame(b, photo)) return null;
  const footPx = Math.hypot(a.x - b.x, a.y - b.y);
  const year = Number(photo.takenOn.slice(0, 4));
  const warnings: ObliqueWarning[] =
    opts.modelYear != null && year < opts.modelYear ? ['OLDER_THAN_MODEL'] : [];
  const score =
    0.45 * cosNorm(viewAngleDeg) +
    0.3 * Math.max(0, 1 - ageYears(photo.takenOn, opts.today) / 8) +
    0.25 * Math.min(1, footPx / 400);
  return {
    photoId: photo.id,
    score: Math.round(score * 1000) / 1000,
    viewAngleDeg: Math.round(viewAngleDeg),
    foot: [a, b],
    footPx: Math.round(footPx),
    warnings,
  };
}

/** Usable photos with their geometry: corners, checked position, oblique. */
export function usablePhotos(
  photos: readonly ObliquePhoto[],
): { photo: ObliquePhoto; geometry: PhotoGeometry }[] {
  return photos.flatMap((photo) => {
    if (!photo.groundCorners || !photo.positionChecked) return [];
    const geometry = photoGeometry({ ...photo, groundCorners: photo.groundCorners });
    if (!geometry || geometry.obliqueness < MIN_OBLIQUENESS) return [];
    return [{ photo, geometry }];
  });
}

/** For each wall, the photos that show it, best first. */
export function chooseForWalls(
  walls: readonly WallLike[],
  photos: readonly ObliquePhoto[],
  options: ChooseOptions = {},
): WallChoice[] {
  const opts = { ...options, today: options.today ?? new Date() };
  const perWall = options.perWall ?? 5;
  const usable = usablePhotos(photos);
  return walls.map((wall) => {
    const candidates = usable
      .flatMap(({ photo, geometry }) => {
        const c = candidate(wall, photo, geometry, opts);
        return c ? [c] : [];
      })
      .sort(
        (x, y) =>
          x.warnings.length - y.warnings.length || y.score - x.score || x.photoId.localeCompare(y.photoId),
      )
      .slice(0, perWall);
    return { wallId: wall.id, facingDeg: wall.facingDeg, candidates };
  });
}

/**
 * Photos to download, at most `max`: every wall's best first, then the second best, and so on.
 * A photo that is best for several walls is downloaded once.
 */
export function photosToDownload(choices: readonly WallChoice[], max = 8): string[] {
  const picked: string[] = [];
  const depth = Math.max(0, ...choices.map((c) => c.candidates.length));
  for (let rank = 0; rank < depth && picked.length < max; rank++) {
    for (const choice of choices) {
      const id = choice.candidates[rank]?.photoId;
      if (id && !picked.includes(id)) picked.push(id);
      if (picked.length >= max) break;
    }
  }
  return picked;
}

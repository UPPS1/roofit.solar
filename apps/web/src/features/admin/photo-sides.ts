// FE-11.3 (CC-10): the customer's photos by side of the house, from the capture info the photo guide
// sent. Photos without that info (older uploads, the plain uploader) go to "unknown".
import type { GeoJsonLineString, RoofPhoto, RoofPhotoCapture } from '@roofit/contracts';

export const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type Compass = (typeof COMPASS)[number];

/** A side of the house (compass direction the wall faces) or a group that has no side. */
export type SideKey = Compass | 'roof' | 'attic' | 'other' | 'unknown';
const SIDE_ORDER: readonly SideKey[] = [...COMPASS, 'roof', 'attic', 'other', 'unknown'];

/** A camera fix this rough says little about where the photo was taken; it is not drawn. */
export const MAX_CAMERA_ACCURACY_M = 30;

export const compassOf = (deg: number): Compass => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]!;

export interface NumberedPhoto {
  photo: RoofPhoto;
  /** 1-based, in the list order (oldest first), the same number as "Kliendi foto n". */
  n: number;
}

export interface PhotoSide {
  key: SideKey;
  photos: NumberedPhoto[];
  /** The walls these photos show (from the guide), each once. */
  walls: GeoJsonLineString[];
}

export function sideOf(capture: RoofPhotoCapture | null | undefined): SideKey {
  if (!capture) return 'unknown';
  if (capture.kind === 'attic') return 'attic';
  if (capture.facingDeg !== undefined) return compassOf(capture.facingDeg);
  return capture.kind === 'roof' ? 'roof' : 'other';
}

const lineKey = (l: GeoJsonLineString) =>
  l.coordinates.map((p) => `${(p[0] ?? 0).toFixed(7)},${(p[1] ?? 0).toFixed(7)}`).join(';');

/** Groups in a fixed order: north, then clockwise round the house, then roof, attic, other, unknown. */
export function photoSides(photos: readonly RoofPhoto[]): PhotoSide[] {
  const byKey = new Map<SideKey, PhotoSide>();
  const seenWalls = new Set<string>();
  photos.forEach((photo, i) => {
    const key = sideOf(photo.capture);
    const side = byKey.get(key) ?? { key, photos: [], walls: [] };
    side.photos.push({ photo, n: i + 1 });
    for (const w of photo.capture?.walls ?? []) {
      const k = lineKey(w);
      if (seenWalls.has(k)) continue;
      seenWalls.add(k);
      side.walls.push(w);
    }
    byKey.set(key, side);
  });
  return SIDE_ORDER.flatMap((k) => byKey.get(k) ?? []);
}

/** True when at least one photo came through the photo guide (then the admin gets the plan view). */
export const hasCaptureInfo = (photos: readonly RoofPhoto[]) => photos.some((p) => p.capture);

/** Where the photo was taken, when the phone knew it well enough. */
export function cameraOf(capture: RoofPhotoCapture | null | undefined) {
  const c = capture?.camera;
  if (!c?.position || (c.accuracyM ?? 0) > MAX_CAMERA_ACCURACY_M) return null;
  return { position: c.position, headingDeg: c.headingDeg };
}

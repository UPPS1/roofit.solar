// CC-11 mocks: oblique aerial photos of the Pilliroo request (roadmap A). The house crop is the drawn
// sample photo; its roof outline starts ~20 px off, like a pose from Fotoladu's corners, and the
// admin's clicks move it onto the house.
import type { ObliquePhoto, ObliquePhotoList, ValidationProblem } from '../generated/aliases';
import pillirooJson from '../../fixtures/oblique/pilliroo-11.json';

const pilliroo = pillirooJson as unknown as ObliquePhotoList;

let byRequest = new Map<string, ObliquePhotoList>();

/** Seeds the Pilliroo request's photos (called from the store's reset). */
export function resetOblique(pillirooRequestId: string): void {
  byRequest = new Map([[pillirooRequestId, structuredClone(pilliroo)]]);
}

export const EMPTY_OBLIQUE: ObliquePhotoList = {
  fetchedAt: null,
  attribution: pilliroo.attribution,
  licenceUrl: pilliroo.licenceUrl,
  walls: [],
  items: [],
};

export function obliqueOf(requestId: string): ObliquePhotoList {
  return structuredClone(byRequest.get(requestId) ?? EMPTY_OBLIQUE);
}

/** The photo with a crop, or undefined. */
export function obliqueCropPhoto(requestId: string, photoId: string): ObliquePhoto | undefined {
  const photo = byRequest.get(requestId)?.items.find((p) => p.id === photoId);
  return photo?.crop ? photo : undefined;
}

/** POST …/oblique-photos: a new search. The mock keeps what it has and only marks the time. */
export function refreshOblique(requestId: string, now: Date): void {
  const list = byRequest.get(requestId) ?? structuredClone(EMPTY_OBLIQUE);
  byRequest.set(requestId, { ...list, fetchedAt: now.toISOString() });
}

export type PoseResult =
  | { ok: true; photo: ObliquePhoto }
  | { ok: false; status: 404 | 409 }
  | { ok: false; status: 422; errors: ValidationProblem['errors'] };

/**
 * POST …/pose: the API fits the camera to the clicks (PnP). The mock moves the outline by the mean
 * offset of the clicks and reports what is left as `rmsPx`.
 */
export function correctPose(requestId: string, photoId: string, body: unknown): PoseResult {
  const list = byRequest.get(requestId);
  const photo = list?.items.find((p) => p.id === photoId);
  if (!list || !photo) return { ok: false, status: 404 };
  if (!photo.crop || !photo.outline || !photo.pose) return { ok: false, status: 409 };

  const raw = (body as { points?: unknown } | null)?.points;
  const errors: ValidationProblem['errors'] = [];
  if (!Array.isArray(raw)) errors.push({ field: 'points', message: 'Vali vähemalt 4 katusenurka' });
  const points = Array.isArray(raw) ? (raw as { pointId?: unknown; x?: unknown; y?: unknown }[]) : [];
  if (Array.isArray(raw) && (points.length < 4 || points.length > 12))
    errors.push({ field: 'points', message: 'Vali 4–12 katusenurka' });
  const known = new Map(photo.outline.points.map((p) => [p.id, p]));
  points.forEach((p, i) => {
    if (typeof p.pointId !== 'string' || !known.has(p.pointId))
      errors.push({ field: `points[${i}].pointId`, message: 'Tundmatu katusenurk' });
    if (typeof p.x !== 'number' || typeof p.y !== 'number' || !Number.isFinite(p.x) || !Number.isFinite(p.y))
      errors.push({ field: `points[${i}]`, message: 'x ja y peavad olema arvud' });
  });
  if (errors.length > 0) return { ok: false, status: 422, errors };

  const pairs = points.map((p) => ({
    from: known.get(p.pointId as string)!,
    x: p.x as number,
    y: p.y as number,
  }));
  const dx = pairs.reduce((s, p) => s + (p.x - p.from.x), 0) / pairs.length;
  const dy = pairs.reduce((s, p) => s + (p.y - p.from.y), 0) / pairs.length;
  const rms = Math.sqrt(
    pairs.reduce((s, p) => s + (p.from.x + dx - p.x) ** 2 + (p.from.y + dy - p.y) ** 2, 0) / pairs.length,
  );
  const round = (v: number) => Math.round(v * 10) / 10;
  photo.outline = {
    rings: photo.outline.rings.map((ring) => ring.map(([x = 0, y = 0]) => [round(x + dx), round(y + dy)])),
    points: photo.outline.points.map((p) => ({ ...p, x: round(p.x + dx), y: round(p.y + dy) })),
  };
  photo.pose = { source: 'admin', focalPx: photo.pose.focalPx, rmsPx: round(rms) };
  return { ok: true, photo: structuredClone(photo) };
}

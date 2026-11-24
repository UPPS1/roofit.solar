// Roadmap A1 (ADR 0004): which Maa- ja Ruumiamet oblique photos show the walls of a request's house.
//
// Lists Fotoladu at the house, ranks the photos per wall (providers/oblique/select.ts), downloads the
// previews of the best ones (at most PREVIEWS_PER_REQUEST) and replaces the request's rows in
// `oblique_photos`. A result younger than LIST_TTL_DAYS is reused, so a request costs Fotoladu one
// list and a few previews, not one per click.
//
// AI-1.2: for up to CROPS_PER_REQUEST photos, one per direction the camera looks, it also stitches a
// full-resolution crop of the house from the tiles (3–5 cm per pixel). The roof refiner gets these.
import { randomUUID } from 'node:crypto';
import { lod2ToRoofModel } from '@roofit/roof-geometry';
import type { Db, DbConnection } from '../db';
import { Prisma } from '../db';
import { ConflictError, NotFoundError } from '../errors';
import { exteriorWalls, type EdgeLike, type FacetLike } from '../facade/walls';
import { photoExpiry } from '../modules/photos/service';
import {
  chooseForWalls,
  ObliqueError,
  photoGeometry,
  photosToDownload,
  type ObliqueClient,
  type ObliquePhoto,
  type ObliqueWarning,
  type PhotoGeometry,
  type PixelBox,
  type Px,
  type WallChoice,
} from '../providers/oblique';
import { photoKey, type PhotoStorage } from '../storage/photo-storage';
import { locateHouseCrop } from './locate';
import { cameraKey, focalsByCamera, type StoredPose } from './pose';

export const LIST_TTL_DAYS = 30;
export const PREVIEWS_PER_REQUEST = 8;
/** House crops: one per direction, at most this many (each is up to 16 tiles, one a second). */
export const CROPS_PER_REQUEST = 4;

/** The `crop` column: a full-resolution crop of the house. */
export type StoredCrop = PixelBox & {
  storageKey: string;
  /** crop pixels per full-resolution pixel */
  scale: number;
};

/** One wall a stored photo shows (the `walls` column). */
export type StoredWall = {
  wallId: string;
  facingDeg: number;
  /** 0 = best photo for this wall */
  rank: number;
  score: number;
  viewAngleDeg: number;
  foot: [Px, Px];
  footPx: number;
  warnings: ObliqueWarning[];
};

export type ObliqueSummary = {
  requestId: string;
  /** true when the stored result was reused without asking Fotoladu */
  cached: boolean;
  fetchedAt: Date;
  /** photos Fotoladu has at the house (all years); 0 when cached */
  listed: number;
  walls: {
    wallId: string;
    facingDeg: number;
    candidates: {
      sourceId: string;
      takenOn: string;
      score: number;
      viewAngleDeg: number;
      footPx: number;
      warnings: ObliqueWarning[];
      preview: boolean;
    }[];
  }[];
  /** AI-1.2: the photos with a house crop, one per direction */
  crops: { sourceId: string; takenOn: string; viewAzimuthDeg: number }[];
};

export type FindDeps = {
  db: Db | DbConnection;
  client: ObliqueClient;
  storage: PhotoStorage;
  retentionMonths: number;
  now?: () => Date;
  log?: { warn: (o: object, m: string) => void };
};

/** The LOD2 building's ground height above sea level (EH2000), null without a usable model. */
export function groundZOf(cityGml: string | null | undefined): number | null {
  if (!cityGml) return null;
  try {
    const z = lod2ToRoofModel(cityGml, { asOf: '2000-01-01' }).groundZ;
    return Number.isFinite(z) ? z : null;
  } catch {
    return null;
  }
}

/** First four digits of the LOD2 laser scan, e.g. "2020 madal" → 2020. */
export function modelYearOf(alsYear: string | null | undefined): number | null {
  const m = /^(\d{4})/.exec(alsYear ?? '');
  return m ? Number(m[1]) : null;
}

function summarize(
  requestId: string,
  rows: {
    sourceId: string;
    takenOn: string;
    walls: unknown;
    storageKey: string | null;
    fetchedAt: Date;
    viewAzimuthDeg: number;
    crop?: unknown;
  }[],
  cached: boolean,
  listed: number,
): ObliqueSummary {
  const byWall = new Map<string, ObliqueSummary['walls'][number] & { ranks: number[] }>();
  for (const row of rows) {
    for (const w of row.walls as StoredWall[]) {
      let entry = byWall.get(w.wallId);
      if (!entry) {
        entry = { wallId: w.wallId, facingDeg: w.facingDeg, candidates: [], ranks: [] };
        byWall.set(w.wallId, entry);
      }
      entry.ranks.push(w.rank);
      entry.candidates.push({
        sourceId: row.sourceId,
        takenOn: row.takenOn,
        score: w.score,
        viewAngleDeg: w.viewAngleDeg,
        footPx: w.footPx,
        warnings: w.warnings,
        preview: row.storageKey !== null,
      });
    }
  }
  const walls = [...byWall.values()].map(({ ranks, candidates, ...wall }) => ({
    ...wall,
    candidates: candidates
      .map((c, i) => ({ c, rank: ranks[i]! }))
      .sort((a, b) => a.rank - b.rank)
      .map((x) => x.c),
  }));
  const fetchedAt = rows.reduce(
    (d, r) => (r.fetchedAt < d ? r.fetchedAt : d),
    rows[0]?.fetchedAt ?? new Date(0),
  );
  const crops = rows
    .filter((r) => r.crop != null)
    .map((r) => ({ sourceId: r.sourceId, takenOn: r.takenOn, viewAzimuthDeg: r.viewAzimuthDeg }));
  return { requestId, cached, fetchedAt, listed, walls, crops };
}

/**
 * Photos to crop: the best one for each direction the camera looks (N, E, S, W quarters), so the
 * agent sees every side once. A photo older than the model counts for little.
 */
export function photosToCrop(
  shown: Map<string, StoredWall[]>,
  geometryOf: (sourceId: string) => PhotoGeometry,
  max = CROPS_PER_REQUEST,
): string[] {
  const best = new Map<number, { id: string; value: number }>();
  for (const [id, walls] of shown) {
    const value = walls.reduce(
      (s, w) => s + w.score * (w.warnings.length > 0 ? 0.3 : 1) * (w.rank === 0 ? 2 : 1),
      0,
    );
    const quarter = Math.round(geometryOf(id).viewAzimuthDeg / 90) % 4;
    const prev = best.get(quarter);
    if (!prev || value > prev.value || (value === prev.value && id < prev.id))
      best.set(quarter, { id, value });
  }
  return [...best.values()]
    .sort((a, b) => b.value - a.value || a.id.localeCompare(b.id))
    .slice(0, max)
    .map((b) => b.id);
}

export function wallsPerPhoto(choices: WallChoice[]): Map<string, StoredWall[]> {
  const out = new Map<string, StoredWall[]>();
  for (const choice of choices) {
    choice.candidates.forEach((c, rank) => {
      const list = out.get(c.photoId) ?? [];
      list.push({
        wallId: choice.wallId,
        facingDeg: choice.facingDeg,
        rank,
        score: c.score,
        viewAngleDeg: c.viewAngleDeg,
        foot: c.foot,
        footPx: c.footPx,
        warnings: c.warnings,
      });
      out.set(c.photoId, list);
    });
  }
  return out;
}

/** Runs in this process, per request: a second caller waits for the first instead of asking again. */
const inFlight = new Map<string, Promise<ObliqueSummary>>();

/**
 * Finds and stores the oblique photos of a measured request. Throws NotFoundError (no request),
 * ConflictError NOT_MEASURED / NO_WALLS, or ObliqueError (Fotoladu down or changed).
 *
 * The find-oblique job (A1.1) and a refinement started by hand can ask for the same request at
 * once: in one process the second gets the first one's result. Across processes the loser of the
 * database write cleans up its files and fails; the refinement then goes on without the photos.
 */
export function findObliquePhotos(
  deps: FindDeps,
  requestId: string,
  opts: { force?: boolean } = {},
): Promise<ObliqueSummary> {
  const running = inFlight.get(requestId);
  if (running) return running;
  const run = findOnce(deps, requestId, opts).finally(() => inFlight.delete(requestId));
  inFlight.set(requestId, run);
  return run;
}

async function findOnce(
  deps: FindDeps,
  requestId: string,
  opts: { force?: boolean },
): Promise<ObliqueSummary> {
  const now = deps.now?.() ?? new Date();
  const { db } = deps;
  const request = await db.roofRequest.findUnique({
    where: { id: requestId },
    include: { measurements: { orderBy: { measuredAt: 'desc' }, take: 1 } },
  });
  if (request === null) throw new NotFoundError('No such request');

  const existing = await db.obliquePhoto.findMany({ where: { requestId }, orderBy: { sourceId: 'asc' } });
  const fresh = now.getTime() - LIST_TTL_DAYS * 24 * 3600 * 1000;
  if (!opts.force && existing.length > 0 && existing.every((r) => r.fetchedAt.getTime() > fresh)) {
    return summarize(requestId, existing, true, 0);
  }

  const measurement = request.measurements[0];
  if (!measurement || !Array.isArray(measurement.facets)) {
    throw new ConflictError('The roof is not measured yet', 'NOT_MEASURED');
  }
  const walls = exteriorWalls(
    measurement.facets as FacetLike[],
    Array.isArray(measurement.edges) ? (measurement.edges as EdgeLike[]) : [],
  );
  if (walls.length === 0) throw new ConflictError('This building has no exterior walls', 'NO_WALLS');

  const points = walls.flatMap((w) => [w.start, w.end]);
  const lon = points.reduce((s, p) => s + p[0], 0) / points.length;
  const lat = points.reduce((s, p) => s + p[1], 0) / points.length;
  const lod2 = request.buildingId
    ? await db.lod2Building.findUnique({
        where: { id: request.buildingId },
        select: { alsYear: true, cityGml: true },
      })
    : null;
  // A2: the ground's height above sea level, for the camera's height above it (flight height − ground)
  const groundZ = groundZOf(lod2?.cityGml);

  const photos = await deps.client.list(lon, lat);
  const choices = chooseForWalls(walls, photos, { modelYear: modelYearOf(lod2?.alsYear), today: now });
  const shown = wallsPerPhoto(choices);
  const byId = new Map(photos.map((p) => [p.id, p]));
  const geometries = new Map<string, PhotoGeometry>();
  const geometryOf = (sourceId: string) => {
    let g = geometries.get(sourceId);
    if (!g) {
      const photo = byId.get(sourceId)!;
      g = photoGeometry({ ...photo, groundCorners: photo.groundCorners! })!;
      geometries.set(sourceId, g);
    }
    return g;
  };
  const toCrop = new Set(photosToCrop(shown, geometryOf));
  const focals = focalsByCamera(photos);
  const building = (measurement.building ?? {}) as { ridgeHeightM?: unknown; eaveHeightM?: unknown };
  const heightM =
    typeof building.ridgeHeightM === 'number'
      ? building.ridgeHeightM
      : typeof building.eaveHeightM === 'number'
        ? building.eaveHeightM + 4
        : 10;

  // previews first, under new keys: a failure leaves the old rows and files as they were
  const rows: Prisma.ObliquePhotoCreateManyInput[] = [];
  const written: string[] = [];
  const expiresAt = photoExpiry(request.createdAt, deps.retentionMonths);
  const toDownload = new Set(photosToDownload(choices, PREVIEWS_PER_REQUEST));
  try {
    for (const [sourceId, wallList] of shown) {
      const photo = byId.get(sourceId) as ObliquePhoto & {
        groundCorners: NonNullable<ObliquePhoto['groundCorners']>;
      };
      const geometry = geometryOf(sourceId);
      const id = randomUUID();
      let storageKey: string | null = null;
      if (toDownload.has(sourceId)) {
        try {
          const jpeg = await deps.client.preview(photo);
          storageKey = photoKey(requestId, id);
          await deps.storage.put(storageKey, jpeg);
          written.push(storageKey);
        } catch (err) {
          // one missing preview is not worth failing the rest; a changed page is
          if (err instanceof ObliqueError && err.code === 'OBLIQUE_FORMAT_CHANGED') throw err;
          deps.log?.warn({ requestId, sourceId, err: String(err) }, 'oblique preview not downloaded');
          storageKey = null;
        }
      }
      let crop: StoredCrop | null = null;
      let pose: StoredPose | null = null;
      if (toCrop.has(sourceId)) {
        try {
          // A2/CC-14: the crop around the house, searched for on a wider crop when the corners are far off
          const located = await locateHouseCrop({
            client: deps.client,
            photo,
            geometry,
            points,
            heightM,
            facets: measurement.facets as FacetLike[],
            focalPx: focals.get(cameraKey(photo)),
            cameraHeightM: groundZ !== null ? photo.flightAltitudeM - groundZ : undefined,
          }).catch((err: unknown) => {
            if (err instanceof ObliqueError && err.code === 'OBLIQUE_FORMAT_CHANGED') throw err;
            deps.log?.warn({ requestId, sourceId, err: String(err) }, 'oblique crop not made');
            return null;
          });
          if (located) {
            const cropKey = photoKey(requestId, randomUUID());
            await deps.storage.put(cropKey, located.crop.jpeg);
            written.push(cropKey);
            crop = { storageKey: cropKey, ...located.crop.box, scale: located.crop.scale };
            pose = located.pose;
            if (located.how === 'not-found')
              deps.log?.warn({ requestId, sourceId }, 'oblique crop: house not found on the photo');
          }
        } catch (err) {
          if (err instanceof ObliqueError && err.code === 'OBLIQUE_FORMAT_CHANGED') throw err;
          deps.log?.warn({ requestId, sourceId, err: String(err) }, 'oblique crop not stored');
        }
      }
      rows.push({
        id,
        requestId,
        sourceId,
        image: photo.image,
        folder: photo.folder,
        takenOn: photo.takenOn,
        flightAltitudeM: Math.round(photo.flightAltitudeM),
        direction: photo.direction,
        widthPx: photo.widthPx,
        heightPx: photo.heightPx,
        groundCorners: photo.groundCorners as unknown as Prisma.InputJsonValue,
        viewAzimuthDeg: Math.round(geometry.viewAzimuthDeg * 10) / 10,
        walls: wallList as unknown as Prisma.InputJsonValue,
        storageKey,
        crop: crop === null ? Prisma.DbNull : (crop as unknown as Prisma.InputJsonValue),
        pose: pose === null ? Prisma.DbNull : (pose as unknown as Prisma.InputJsonValue),
        fetchedAt: now,
        expiresAt,
      });
    }
  } catch (err) {
    await Promise.allSettled(written.map((k) => deps.storage.delete(k)));
    throw err;
  }

  try {
    await db.obliquePhoto.deleteMany({ where: { requestId } });
    if (rows.length > 0) await db.obliquePhoto.createMany({ data: rows });
  } catch (err) {
    // e.g. another process stored the same photos meanwhile (unique requestId + sourceId)
    await Promise.allSettled(written.map((k) => deps.storage.delete(k)));
    throw err;
  }
  await Promise.allSettled(existing.flatMap((r) => filesOf(r).map((k) => deps.storage.delete(k))));

  return summarize(
    requestId,
    rows.map((r) => ({
      ...r,
      takenOn: r.takenOn,
      walls: r.walls,
      storageKey: r.storageKey ?? null,
      fetchedAt: now,
      crop: r.crop === Prisma.DbNull ? null : r.crop,
    })),
    false,
    photos.length,
  );
}

/** Preview and crop files of a stored row. */
export function filesOf(row: { storageKey: string | null; crop?: unknown }): string[] {
  const crop = row.crop as Partial<StoredCrop> | null | undefined;
  return [row.storageKey, typeof crop?.storageKey === 'string' ? crop.storageKey : null].filter(
    (k): k is string => k !== null,
  );
}

/** Retention: deletes expired oblique photos, previews and crops first, then the rows. */
export async function purgeExpiredObliquePhotos(
  db: Db | DbConnection,
  storage: PhotoStorage,
  now: Date = new Date(),
): Promise<number> {
  const rows = await db.obliquePhoto.findMany({ where: { expiresAt: { lte: now } }, take: 500 });
  const results = await Promise.allSettled(
    rows.map((r) => Promise.all(filesOf(r).map((k) => storage.delete(k)))),
  );
  const gone = rows.filter((_, i) => results[i]!.status === 'fulfilled').map((r) => r.id);
  if (gone.length > 0) await db.obliquePhoto.deleteMany({ where: { id: { in: gone } } });
  return gone.length;
}

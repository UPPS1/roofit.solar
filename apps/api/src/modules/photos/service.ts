// Customer photos (CC-7): upload with limits, admin listing, the photos the AI agent sees, retention.
import type { RoofPhotoCapture } from '@roofit/contracts';
import { asCapture, describeCapture, pickForAgent } from './capture';
import { randomUUID } from 'node:crypto';
import type { RoofPhoto, RoofPhotoUploadResult } from '@roofit/contracts';
import type { Db, DbConnection } from '../../db';
import { AppError, ConflictError } from '../../errors';
import { photoKey, type PhotoStorage } from '../../storage/photo-storage';
import { toPhoto } from './mapper';
import { normalizePhoto, UnsupportedPhotoError } from './process';
import { createPhotoRepo } from './repo';

/** At most this many photos per request (all uploads together). */
export const MAX_PHOTOS = 10;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
/** The AI agent sees the newest photos, at most this many per refinement. */
export const MAX_AGENT_PHOTOS = 4;

/** Photos for an AI agent: the images and, per photo, the capture info and its note (CC-10). */
export type AgentPhotos = {
  ids: string[];
  images: Buffer[];
  captures: (RoofPhotoCapture | null)[];
  /** One English line per photo for the agent, null without capture info. No coordinates. */
  notes: (string | null)[];
};
/** CC-9: building-step photos not attached to a request are deleted after this many days. */
export const BUILDING_PHOTO_DAYS = 7;

export class PhotoTooLargeError extends AppError {
  constructor(detail = 'A photo is larger than 10 MB or there are more than 10 photos') {
    super(413, 'Payload Too Large', 'PHOTO_TOO_LARGE', detail);
  }
}

export class PhotoTypeError extends AppError {
  constructor(detail = 'Not a JPEG, PNG, WebP or HEIC photo, or it cannot be opened') {
    super(415, 'Unsupported Media Type', 'PHOTO_TYPE_UNSUPPORTED', detail);
  }
}

/** The photo is deleted when the request's retention ends (RETENTION_MONTHS after the enquiry). */
export function photoExpiry(requestCreatedAt: Date, retentionMonths: number): Date {
  const d = new Date(requestCreatedAt);
  d.setUTCMonth(d.getUTCMonth() + retentionMonths);
  return d;
}

export function createPhotoService(
  db: Db | DbConnection,
  storage: PhotoStorage,
  opts: { retentionMonths: number; now?: () => Date },
) {
  const repo = createPhotoRepo(db);
  const now = opts.now ?? (() => new Date());

  /** The images of the rows, in order; a row whose file is gone (retention ran) is skipped. */
  async function load(rows: { id: string; storageKey: string; capture: unknown }[]): Promise<AgentPhotos> {
    const out: AgentPhotos = { ids: [], images: [], captures: [], notes: [] };
    for (const row of rows) {
      const data = await storage.get(row.storageKey);
      if (data === null) continue;
      const capture = asCapture(row.capture);
      out.ids.push(row.id);
      out.images.push(data);
      out.captures.push(capture);
      out.notes.push(describeCapture(capture));
    }
    return out;
  }

  return {
    /** Normalises and stores the photos; all or none. */
    async upload(
      request: { id: string; createdAt: Date },
      files: Buffer[],
      captures: readonly (RoofPhotoCapture | null)[] = [],
    ): Promise<RoofPhotoUploadResult> {
      if (files.length > MAX_PHOTOS || files.some((f) => f.length > MAX_PHOTO_BYTES)) {
        throw new PhotoTooLargeError();
      }
      const before = await repo.countByRequest(request.id);
      if (before + files.length > MAX_PHOTOS) {
        throw new ConflictError(`A request can have at most ${MAX_PHOTOS} photos`, 'PHOTO_LIMIT_REACHED');
      }

      const normalized = [];
      for (const [i, file] of files.entries()) {
        try {
          normalized.push(await normalizePhoto(file));
        } catch (err) {
          if (err instanceof UnsupportedPhotoError)
            throw new PhotoTypeError(`Photo ${i + 1}: ${err.message}`);
          throw err;
        }
      }

      const createdAt = now();
      const expiresAt = photoExpiry(request.createdAt, opts.retentionMonths);
      const rows = normalized.map((p, i) => {
        const id = randomUUID();
        return {
          id,
          requestId: request.id,
          capture: captures[i] ?? null,
          storageKey: photoKey(request.id, id),
          widthPx: p.widthPx,
          heightPx: p.heightPx,
          sizeBytes: p.jpeg.length,
          createdAt,
          expiresAt,
          jpeg: p.jpeg,
        };
      });
      const removeFiles = () => Promise.allSettled(rows.map((r) => storage.delete(r.storageKey)));

      try {
        for (const r of rows) await storage.put(r.storageKey, r.jpeg);
        await repo.createMany(rows.map(({ jpeg: _jpeg, ...row }) => row));
      } catch (err) {
        await removeFiles();
        throw err;
      }

      // two uploads at the same time may both have passed the check above
      const total = await repo.countByRequest(request.id);
      if (total > MAX_PHOTOS) {
        await repo.deleteByIds(rows.map((r) => r.id));
        await removeFiles();
        throw new ConflictError(`A request can have at most ${MAX_PHOTOS} photos`, 'PHOTO_LIMIT_REACHED');
      }

      return {
        items: rows.map((r) => ({ id: r.id, createdAt: r.createdAt.toISOString() })),
        photoCount: total,
        maxPhotos: MAX_PHOTOS,
      };
    },

    /**
     * CC-9: photos on the building step, before a request. Kept for BUILDING_PHOTO_DAYS unless a
     * request attaches them (`attachToRequest`). The key is `<photoId>/<photoId>.jpg`, so it stays the
     * same when the photo is attached.
     */
    async uploadForBuilding(
      buildingId: string,
      files: Buffer[],
      captures: readonly (RoofPhotoCapture | null)[] = [],
    ): Promise<RoofPhotoUploadResult> {
      if (files.length > MAX_PHOTOS || files.some((f) => f.length > MAX_PHOTO_BYTES)) {
        throw new PhotoTooLargeError();
      }
      const normalized = [];
      for (const [i, file] of files.entries()) {
        try {
          normalized.push(await normalizePhoto(file));
        } catch (err) {
          if (err instanceof UnsupportedPhotoError)
            throw new PhotoTypeError(`Photo ${i + 1}: ${err.message}`);
          throw err;
        }
      }
      const createdAt = now();
      const expiresAt = new Date(createdAt.getTime() + BUILDING_PHOTO_DAYS * 24 * 3600 * 1000);
      const rows = normalized.map((p, i) => {
        const id = randomUUID();
        return {
          id,
          requestId: null,
          buildingId,
          capture: captures[i] ?? null,
          storageKey: photoKey(id, id),
          widthPx: p.widthPx,
          heightPx: p.heightPx,
          sizeBytes: p.jpeg.length,
          createdAt,
          expiresAt,
          jpeg: p.jpeg,
        };
      });
      try {
        for (const r of rows) await storage.put(r.storageKey, r.jpeg);
        await repo.createMany(rows.map(({ jpeg: _jpeg, ...row }) => row));
      } catch (err) {
        await Promise.allSettled(rows.map((r) => storage.delete(r.storageKey)));
        throw err;
      }
      return {
        items: rows.map((r) => ({ id: r.id, createdAt: r.createdAt.toISOString() })),
        photoCount: rows.length,
        maxPhotos: MAX_PHOTOS,
      };
    },

    /** CC-9: the building's unattached photos among `ids` (the rest are ignored), newest first. */
    async ofBuilding(buildingId: string, ids: string[]): Promise<string[]> {
      if (ids.length === 0) return [];
      return (await repo.unattachedOfBuilding(buildingId, ids)).map((r) => r.id);
    },

    /** CC-9: attaches building-step photos to the new request; returns how many were attached. */
    async attachToRequest(
      ids: string[],
      buildingId: string,
      request: { id: string; createdAt: Date },
    ): Promise<number> {
      if (ids.length === 0) return 0;
      const { count } = await repo.attach(
        ids.slice(0, MAX_PHOTOS),
        buildingId,
        request.id,
        photoExpiry(request.createdAt, opts.retentionMonths),
      );
      return count;
    },

    /** CC-9: the images of the given photos for the agent (at most MAX_AGENT_PHOTOS, newest first). */
    async imagesFor(ids: string[]): Promise<AgentPhotos> {
      return load((await repo.byIds(ids)).slice(0, MAX_AGENT_PHOTOS));
    },

    count(requestId: string): Promise<number> {
      return repo.countByRequest(requestId);
    },

    async list(requestId: string): Promise<RoofPhoto[]> {
      return (await repo.listByRequest(requestId)).map(toPhoto);
    },

    /** The JPEG of one photo of the request; null when either does not exist. */
    async content(requestId: string, photoId: string): Promise<Buffer | null> {
      const row = await repo.find(requestId, photoId);
      return row === null ? null : storage.get(row.storageKey);
    },

    /**
     * The photos for the AI agent, at most `limit`, newest first. With photo-guide info (CC-10) as
     * many sides of the house as possible (`pickForAgent`), otherwise simply the newest.
     * `selectedAt` tells the refine-roof job which photos arrived while the agent was running.
     */
    async forAgent(requestId: string, limit = MAX_AGENT_PHOTOS): Promise<AgentPhotos & { selectedAt: Date }> {
      const selectedAt = now();
      const rows = await repo.newest(requestId, MAX_PHOTOS, selectedAt);
      const withCapture = rows.map((r) => ({ row: r, capture: asCapture(r.capture) }));
      const picked = pickForAgent(withCapture, limit).map((i) => rows[i]!);
      return { ...(await load(picked)), selectedAt };
    },

    countUploadedAfter(requestId: string, after: Date): Promise<number> {
      return repo.countCreatedAfter(requestId, after);
    },
  };
}

export type PhotoService = ReturnType<typeof createPhotoService>;

/**
 * Retention (RETENTION_MONTHS): deletes expired photos, files first, then the rows. Returns how many
 * were deleted. A file that cannot be deleted keeps its row, so the next run tries again.
 */
export async function purgeExpiredPhotos(
  db: Db | DbConnection,
  storage: PhotoStorage,
  now: Date = new Date(),
  batch = 500,
): Promise<number> {
  const repo = createPhotoRepo(db);
  let deleted = 0;
  for (;;) {
    const rows = await repo.expired(now, batch);
    if (rows.length === 0) return deleted;
    const results = await Promise.allSettled(rows.map((r) => storage.delete(r.storageKey)));
    const gone = rows.filter((_, i) => results[i]!.status === 'fulfilled').map((r) => r.id);
    if (gone.length > 0) await repo.deleteByIds(gone);
    deleted += gone.length;
    if (gone.length < rows.length || rows.length < batch) return deleted;
  }
}

/** Runs the retention purge now and then once a day; returns a function that stops it. */
export function schedulePhotoRetention(
  db: Db | DbConnection,
  storage: PhotoStorage,
  log: { info: (o: object, m: string) => void; warn: (o: object, m: string) => void },
  intervalMs = 24 * 60 * 60 * 1000,
): () => void {
  const run = () =>
    purgeExpiredPhotos(db, storage).then(
      (n) => {
        if (n > 0) log.info({ deleted: n }, 'photo retention: expired photos deleted');
      },
      (err: unknown) => log.warn({ err: String(err) }, 'photo retention failed'),
    );
  void run();
  const timer = setInterval(() => void run(), intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}

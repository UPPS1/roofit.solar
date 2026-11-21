// Database access for customer photos (CC-7).
import type { Db, DbConnection } from '../../db';

export function createPhotoRepo(db: Db | DbConnection) {
  return {
    createMany(
      rows: {
        id: string;
        requestId: string;
        storageKey: string;
        widthPx: number;
        heightPx: number;
        sizeBytes: number;
        createdAt: Date;
        expiresAt: Date;
      }[],
    ) {
      return db.roofPhoto.createMany({ data: rows });
    },

    /** Oldest first (upload order). */
    listByRequest(requestId: string) {
      return db.roofPhoto.findMany({ where: { requestId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    },

    countByRequest(requestId: string) {
      return db.roofPhoto.count({ where: { requestId } });
    },

    find(requestId: string, photoId: string) {
      return db.roofPhoto.findFirst({ where: { id: photoId, requestId } });
    },

    /** What the AI agent sees: the newest photos that have not expired. */
    newest(requestId: string, take: number, now: Date) {
      return db.roofPhoto.findMany({
        where: { requestId, expiresAt: { gt: now } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take,
      });
    },

    countCreatedAfter(requestId: string, after: Date) {
      return db.roofPhoto.count({ where: { requestId, createdAt: { gt: after } } });
    },

    expired(now: Date, take: number) {
      return db.roofPhoto.findMany({
        where: { expiresAt: { lte: now } },
        orderBy: { expiresAt: 'asc' },
        take,
      });
    },

    deleteByIds(ids: string[]) {
      return db.roofPhoto.deleteMany({ where: { id: { in: ids } } });
    },
  };
}

export type PhotoRepo = ReturnType<typeof createPhotoRepo>;

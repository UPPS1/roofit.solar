// Database access for customer photos (CC-7).
import { Prisma, type Db, type DbConnection } from '../../db';

export function createPhotoRepo(db: Db | DbConnection) {
  return {
    createMany(
      rows: {
        id: string;
        requestId: string | null;
        buildingId?: string | null;
        storageKey: string;
        widthPx: number;
        heightPx: number;
        sizeBytes: number;
        createdAt: Date;
        expiresAt: Date;
        /** CC-10: the photo guide's capture info; null = none */
        capture?: unknown;
      }[],
    ) {
      return db.roofPhoto.createMany({
        data: rows.map(({ capture, ...row }) => ({
          ...row,
          capture: capture == null ? Prisma.DbNull : (capture as Prisma.InputJsonValue),
        })),
      });
    },

    /** CC-9: building-step photos (not attached to a request) among `ids`. */
    unattachedOfBuilding(buildingId: string, ids: string[]) {
      return db.roofPhoto.findMany({
        where: { id: { in: ids }, buildingId, requestId: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      });
    },

    /** CC-9: photos by id, newest first (for the agent). */
    byIds(ids: string[]) {
      return db.roofPhoto.findMany({
        where: { id: { in: ids } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      });
    },

    /** CC-9: attaches the building's unattached photos to a request, with the request's retention. */
    attach(ids: string[], buildingId: string, requestId: string, expiresAt: Date) {
      return db.roofPhoto.updateMany({
        where: { id: { in: ids }, buildingId, requestId: null },
        data: { requestId, expiresAt },
      });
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

    /** What the AI agent chooses from: the newest photos that have not expired. */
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

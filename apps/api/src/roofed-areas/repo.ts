import type { Db } from '../db';
import type { RoofedAreaRecord } from './parse';

export function createRoofedAreaRepo(db: Db) {
  return {
    async upsertMany(records: RoofedAreaRecord[]): Promise<void> {
      await Promise.all(
        records.map(({ id, ...rest }) =>
          db.roofedArea.upsert({
            where: { id },
            create: { id, ...rest },
            update: { ...rest, importedAt: new Date() },
          }),
        ),
      );
    },

    /** Areas whose centre is within `marginM` of the point (EPSG:3301). */
    async findNear(x: number, y: number, marginM: number) {
      return db.roofedArea.findMany({
        where: {
          centerX: { gte: x - marginM, lte: x + marginM },
          centerY: { gte: y - marginM, lte: y + marginM },
        },
        select: { id: true, ring: true },
      });
    },
  };
}

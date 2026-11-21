// lod2_buildings access (BE-6.1).
import type { GeoJsonPolygon } from '@roofit/contracts';
import type { Db } from '../db';
import type { Lod2BuildingRecord } from './record';

export type Lod2Candidate = { id: string; footprint: GeoJsonPolygon; areaM2: number };

export function createLod2Repo(db: Db) {
  return {
    /** Inserts or updates the rows by id (re-importing a file refreshes its buildings). */
    async upsertMany(records: Lod2BuildingRecord[]): Promise<void> {
      await Promise.all(
        records.map(({ id, ...rest }) =>
          db.lod2Building.upsert({
            where: { id },
            create: { id, ...rest },
            update: { ...rest, importedAt: new Date() },
          }),
        ),
      );
    },

    async findById(id: string) {
      return db.lod2Building.findUnique({ where: { id } });
    },

    /**
     * Buildings whose footprint centre lies within `marginM` of the point (EPSG:3301). The caller
     * filters by the exact footprint distance; the margin covers the centre-to-edge distance.
     */
    async findNear(x: number, y: number, marginM: number, limit = 200): Promise<Lod2Candidate[]> {
      const rows = await db.lod2Building.findMany({
        where: {
          centerX: { gte: x - marginM, lte: x + marginM },
          centerY: { gte: y - marginM, lte: y + marginM },
        },
        select: { id: true, footprint: true, areaM2: true },
        take: limit,
      });
      return rows.map((r) => ({
        id: r.id,
        footprint: r.footprint as unknown as GeoJsonPolygon,
        areaM2: r.areaM2,
      }));
    },

    async count(): Promise<number> {
      return db.lod2Building.count();
    },
  };
}

export type Lod2Repo = ReturnType<typeof createLod2Repo>;

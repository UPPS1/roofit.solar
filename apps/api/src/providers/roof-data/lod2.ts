// Real roof data: imported LOD2 building → @roofit/roof-geometry (BE-6.1, ADR 0001).
//
// lod2_buildings row → lod2ToRoofModel → measureRoof → default layoutPanels. A missing row is
// "no roof data" (null → needs_manual_review). A GeometryError propagates: the job turns it into
// GEOMETRY_INVALID, also a manual review. Other errors are technical and are retried by the queue.
import { layoutPanels, lod2ToRoofModel, measureRoof } from '@roofit/roof-geometry';
import type { Db } from '../../db';
import { createLod2Repo } from '../../lod2/repo';
import { toProduct } from '../../modules/products/mapper';
import { createProductRepo } from '../../modules/products/repo';
import type { RoofData, RoofDataProvider } from './types';

export type Lod2RoofDataOptions = {
  /** Today, for the data-age quality rule (roof-measurements.md §4). */
  now?: () => Date;
};

export function createLod2RoofDataProvider(db: Db, opts: Lod2RoofDataOptions = {}): RoofDataProvider {
  const now = opts.now ?? (() => new Date());
  const lod2 = createLod2Repo(db);
  const products = createProductRepo(db);

  return {
    name: 'lod2-ee',
    async measure(buildingId) {
      const row = await lod2.findById(buildingId);
      if (row === null) return null;

      const model = lod2ToRoofModel(row.cityGml, { asOf: now().toISOString().slice(0, 10) });
      const measurement = measureRoof(model);

      // default layout with the first active product; the admin can recompute it (BE-6.3)
      const [product] = await products.listActive();
      const layout = product ? layoutPanels(model, toProduct(product)) : null;

      const data: RoofData = {
        measurement,
        layout,
        raw: {
          provider: 'lod2-ee',
          buildingId: row.id,
          ehrCode: row.ehrCode,
          adsOid: row.adsOid,
          gmlId: row.gmlId,
          alsYear: row.alsYear,
          lod2Modified: row.lod2Modified,
          source: row.source,
          importedAt: row.importedAt.toISOString(),
          cityGml: row.cityGml,
        },
      };
      return data;
    },
  };
}

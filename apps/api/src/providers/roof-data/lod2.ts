// Real roof data: imported LOD2 building → @roofit/roof-geometry (BE-6.1, ADR 0001).
//
// lod2_buildings row → lod2ToRoofModel → measureRoof → default layoutPanels. A missing row is
// "no roof data" (null → needs_manual_review). A GeometryError propagates: the job turns it into
// GEOMETRY_INVALID, also a manual review. Other errors are technical and are retried by the queue.
import { layoutPanels, lod2ToRoofModel, measureRoof, toWgs84 } from '@roofit/roof-geometry';
import { withRoofCompletion } from '../../completion/apply';
import type { Db } from '../../db';
import { createLod2Repo } from '../../lod2/repo';
import { toProduct } from '../../modules/products/mapper';
import { createProductRepo } from '../../modules/products/repo';
import { createSimpleEstimator, withProduction, type ProductionEstimator } from '../production';
import type { RoofData, RoofDataProvider } from './types';

export type Lod2RoofDataOptions = {
  /** Today, for the data-age quality rule (roof-measurements.md §4). */
  now?: () => Date;
  /** Annual production of the default layout (BE-6.2). Default: the simple table. */
  production?: ProductionEstimator;
};

export function createLod2RoofDataProvider(db: Db, opts: Lod2RoofDataOptions = {}): RoofDataProvider {
  const now = opts.now ?? (() => new Date());
  const lod2 = createLod2Repo(db);
  const products = createProductRepo(db);
  const production = opts.production ?? createSimpleEstimator();

  return {
    name: 'lod2-ee',
    async measure(buildingId) {
      const row = await lod2.findById(buildingId);
      if (row === null) return null;

      const parsed = lod2ToRoofModel(row.cityGml, {
        asOf: now().toISOString().slice(0, 10),
        equalGables: false,
      });
      const model = await withRoofCompletion(db, parsed, {
        buildingId: row.id,
        cityGml: row.cityGml,
        alsYear: row.alsYear,
      });
      const measurement = measureRoof(model);

      // default layout with the first active product; the admin can recompute it (BE-6.3)
      const [product] = await products.listActive();
      // production at the building's footprint centre (BE-6.2)
      const [lng, lat] = toWgs84({ x: row.centerX, y: row.centerY }) as [number, number];
      const layout = product
        ? await withProduction(
            layoutPanels(model, toProduct(product)),
            measurement.facets,
            { lat, lng },
            production,
          )
        : null;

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

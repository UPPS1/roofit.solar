// Roof preview on the building step, before any request exists (CC-5).
//
// Measures the building with the same RoofDataProvider as the measure-roof job (LOD2 or fixture) and
// lays out panels like BE-6.3, but writes nothing: every call computes again and the ids are temporary.
import { randomUUID } from 'node:crypto';
import type { BuildingRoof, LayoutParams, PanelLayout } from '@roofit/contracts';
import { GeometryError, layoutPanels, lod2ToRoofModel, type RoofModel } from '@roofit/roof-geometry';
import { withRoofCompletion } from '../../completion/apply';
import type { Db } from '../../db';
import { NotFoundError, ValidationError } from '../../errors';
import { withProduction, type ProductionEstimator } from '../../providers/production';
import type { RoofData, RoofDataProvider } from '../../providers/roof-data';
import { roofModelFromMeasurement } from '../layouts/roof-model';
import { footprintCentre } from '../layouts/service';
import { toProduct } from '../products/mapper';
import { createProductRepo } from '../products/repo';

const NO_ROOF_DATA = 'Hoone kohta puuduvad katuse 3D-andmed.';
const GEOMETRY_INVALID = 'Hoone 3D-andmeid ei õnnestunud automaatselt mõõta.';

type Lod2Raw = { provider: 'lod2-ee'; cityGml: string; buildingId?: string; alsYear?: string | null };
const isLod2Raw = (raw: unknown): raw is Lod2Raw =>
  typeof raw === 'object' &&
  raw !== null &&
  (raw as { provider?: unknown }).provider === 'lod2-ee' &&
  typeof (raw as { cityGml?: unknown }).cityGml === 'string';

/** The building's roof data, or 404 when there is none or it cannot be measured automatically. */
export async function measureBuilding(roofData: RoofDataProvider, buildingId: string): Promise<RoofData> {
  let data: RoofData | null;
  try {
    data = await roofData.measure(buildingId);
  } catch (err) {
    if (err instanceof GeometryError) throw new NotFoundError(GEOMETRY_INVALID, 'GEOMETRY_INVALID');
    throw err;
  }
  if (data === null) throw new NotFoundError(NO_ROOF_DATA, 'NO_ROOF_DATA');
  return data;
}

/** The model that was measured: parsed again from LOD2, or rebuilt from the measurement (fixtures). */
export async function roofModelOf(db: Db, data: RoofData, asOf: string): Promise<RoofModel> {
  if (!isLod2Raw(data.raw)) {
    return roofModelFromMeasurement({ ...data.measurement, measuredAt: data.measurement.measuredAt ?? asOf });
  }
  const model = lod2ToRoofModel(data.raw.cityGml, { asOf, equalGables: false });
  if (!data.raw.buildingId) return model;
  return withRoofCompletion(db, model, {
    buildingId: data.raw.buildingId,
    cityGml: data.raw.cityGml,
    alsYear: data.raw.alsYear ?? null,
  });
}

export type RoofPreviewDeps = {
  db: Db;
  roofData: RoofDataProvider;
  production: ProductionEstimator;
  now?: () => Date;
};

export function createRoofPreviewService(deps: RoofPreviewDeps) {
  const products = createProductRepo(deps.db);
  const now = deps.now ?? (() => new Date());

  const measure = (buildingId: string) => measureBuilding(deps.roofData, buildingId);
  const modelOf = (data: RoofData, asOf: string) => roofModelOf(deps.db, data, asOf);

  return {
    async roof(buildingId: string): Promise<BuildingRoof> {
      const data = await measure(buildingId);
      const at = now().toISOString();
      return {
        buildingId,
        measurement: { ...data.measurement, id: randomUUID(), measuredAt: data.measurement.measuredAt ?? at },
        layout: data.layout ? { ...data.layout, id: randomUUID(), createdAt: at } : null,
      };
    },

    async layout(buildingId: string, params: LayoutParams): Promise<PanelLayout> {
      const product = await products.findById(params.productId);
      if (product === null || !product.active) {
        throw new ValidationError([{ field: 'productId', message: 'tundmatu või mitteaktiivne toode' }]);
      }
      const data = await measure(buildingId);
      const facetIds = new Set(data.measurement.facets.map((f) => f.id));
      const unknown = (params.includeFacetIds ?? []).filter((id) => !facetIds.has(id));
      if (unknown.length > 0) {
        throw new ValidationError([
          { field: 'includeFacetIds', message: `tundmatu tahk: ${unknown.join(', ')}` },
        ]);
      }

      const at = now().toISOString();
      const layout = await withProduction(
        layoutPanels(await modelOf(data, at.slice(0, 10)), toProduct(product), {
          setbacks: params.setbacks,
          mounting: params.mounting,
          includeFacetIds: params.includeFacetIds,
          minFacetAreaM2: params.minFacetAreaM2,
        }),
        data.measurement.facets,
        footprintCentre(data.measurement.building.footprint),
        deps.production,
      );
      return { ...layout, id: randomUUID(), createdAt: at };
    },
  };
}

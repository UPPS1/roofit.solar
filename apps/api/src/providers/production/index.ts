// Chooses the production estimator and applies it to a layout (BE-6.2).
import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import type { Config } from '../../config';
import { createPvgisEstimator } from './pvgis';
import { createSimpleEstimator } from './simple';
import type { ProductionEstimator } from './types';

export type { ProductionEstimator, ProductionInput, ProductionResult } from './types';
export { createPvgisEstimator, pvgisAspect, pvgisQuery, PVGIS_URL } from './pvgis';
export { createSimpleEstimator } from './simple';

/** PRODUCTION_ESTIMATOR=pvgis (default, falls back to simple) | simple. */
export function createProductionEstimator(config: Config): ProductionEstimator {
  return config.productionEstimator === 'simple' ? createSimpleEstimator() : createPvgisEstimator();
}

type Layout = Omit<PanelLayout, 'id' | 'createdAt'>;

/**
 * Recomputes `annualKwh` per facet and in total, and `production`, with the estimator.
 * Facet pitch and azimuth come from the measurement; `lat`/`lng` is the building.
 */
export async function withProduction(
  layout: Layout,
  facets: Pick<RoofMeasurement, 'facets'>['facets'],
  location: { lat: number; lng: number },
  estimator: ProductionEstimator,
): Promise<Layout> {
  const byId = new Map(facets.map((f) => [f.id, f]));
  const result = await estimator.estimate({
    ...location,
    facets: layout.perFacet.map((pf) => {
      const f = byId.get(pf.facetId);
      return {
        facetId: pf.facetId,
        pitchDeg: f?.pitchDeg ?? 0,
        azimuthDeg: f?.azimuthDeg ?? 180,
        kwp: pf.kwp,
      };
    }),
  });
  const perFacet = layout.perFacet.map((pf) => ({ ...pf, annualKwh: result.perFacetKwh[pf.facetId] ?? 0 }));
  return {
    ...layout,
    perFacet,
    totals: { ...layout.totals, annualKwh: perFacet.reduce((s, pf) => s + pf.annualKwh, 0) },
    production: { method: result.method, assumptions: result.assumptions },
  };
}

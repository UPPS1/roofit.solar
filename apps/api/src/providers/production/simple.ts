// `simple` estimate (§3.5): kWp × specific yield from the table in @roofit/roof-geometry.
import { SIMPLE_PRODUCTION_ASSUMPTIONS, simpleSpecificYield } from '@roofit/roof-geometry';
import type { ProductionEstimator } from './types';

export function createSimpleEstimator(): ProductionEstimator {
  return {
    name: 'simple',
    estimate({ facets }) {
      const perFacetKwh = Object.fromEntries(
        facets.map((f) => [f.facetId, f.kwp > 0 ? f.kwp * simpleSpecificYield(f.azimuthDeg, f.pitchDeg) : 0]),
      );
      return Promise.resolve({ method: 'simple', perFacetKwh, assumptions: SIMPLE_PRODUCTION_ASSUMPTIONS });
    },
  };
}

// Chooses the building source from the configuration (BE-3.3).
//
// Only the fixture source exists so far. The real LOD2 source (ADR 0001) needs the CityGML import
// of BE-6; until then `BUILDINGS=lod2` is rejected at start-up rather than failing per request.
import type { Config } from '../../config';
import { createFixtureBuildingProvider } from './fixture';
import type { BuildingProvider } from './types';

export type { BuildingProvider } from './types';
export { createFixtureBuildingProvider } from './fixture';
export { containsPoint, distanceToPolygonM, pointInRing } from './geo';

export function createBuildingProvider(_config: Config): BuildingProvider {
  return createFixtureBuildingProvider();
}

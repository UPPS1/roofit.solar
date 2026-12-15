// Chooses the building source from the configuration (BE-3.3, BE-6.1).
//
// BUILDINGS=fixture: in-memory, no data, no database. BUILDINGS=lod2: the imported LOD2 models
// (`pnpm --filter @roofit/api data:import-lod2`), which need the database.
import type { Config } from '../../config';
import type { Db } from '../../db';
import { createFixtureBuildingProvider } from './fixture';
import { createLod2BuildingProvider } from './lod2';
import type { BuildingProvider } from './types';

export type { BuildingProvider } from './types';
export { createFixtureBuildingProvider } from './fixture';
export { createLod2BuildingProvider } from './lod2';
export { containsPoint, distanceToPolygonM, pointInRing } from './geo';

export function createBuildingProvider(config: Config, db?: Db): BuildingProvider {
  if (config.buildings === 'lod2') {
    if (db === undefined) throw new Error('BUILDINGS=lod2 needs the database (DATABASE_URL)');
    return createLod2BuildingProvider(db);
  }
  return createFixtureBuildingProvider();
}

// Chooses the roof data source from the configuration (BE-6.1).
import type { Config } from '../../config';
import type { Db } from '../../db';
import { createEhrRegister } from '../building-register/ehr';
import { createProductionEstimator } from '../production';
import { createFixtureRoofDataProvider } from './fixture';
import { createLod2RoofDataProvider } from './lod2';
import type { RoofDataProvider } from './types';

export type { RoofData, RoofDataProvider } from './types';

/** BUILDINGS=lod2 → imported LOD2 models (ADR 0001); fixture → contract fixtures. */
export function createRoofDataProvider(config: Config, db: Db): RoofDataProvider {
  return config.buildings === 'lod2'
    ? createLod2RoofDataProvider(db, {
        production: createProductionEstimator(config),
        register: config.buildingRegister ? createEhrRegister(config.buildingRegister) : undefined,
      })
    : createFixtureRoofDataProvider();
}

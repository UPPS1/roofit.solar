// Roof data from the contract fixtures (BE-4.2).
//
// Temporary: it answers for the fixture buildings that have a measurement, which is what makes the
// whole customer flow work end to end before the real LOD2 pipeline (BE-6.1) exists. Buildings
// without fixture data (sheds, neighbours) answer null, so the needs_manual_review path is real too.
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import type { RoofData, RoofDataProvider } from './types';

const require = createRequire(import.meta.url);
const fixturesDir = dirname(require.resolve('@roofit/contracts/fixtures/products.json'));

/** fixture-bld-gable-10x8-30 → gable-10x8-30; the EHR building is the Pilliroo roof. */
export function roofIdFor(buildingId: string): string | null {
  if (buildingId === 'ehr-121388566') return 'pilliroo-11';
  const prefix = 'fixture-bld-';
  return buildingId.startsWith(prefix) ? buildingId.slice(prefix.length) : null;
}

const readJson = <T>(file: string): T | null =>
  existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : null;

export function createFixtureRoofDataProvider(): RoofDataProvider {
  return {
    name: 'fixture',
    measure(buildingId) {
      const roofId = roofIdFor(buildingId);
      if (roofId === null) return Promise.resolve(null);

      const measurement = readJson<RoofMeasurement>(join(fixturesDir, 'measurements', `${roofId}.json`));
      if (measurement === null) return Promise.resolve(null);
      const layout = readJson<PanelLayout>(join(fixturesDir, 'layouts', `${roofId}.json`));

      // the stored ids and timestamps are assigned when the rows are written, not taken from the fixture
      const { id: _id, measuredAt: _measuredAt, ...m } = measurement;
      const data: RoofData = { measurement: m, layout: null };
      if (layout !== null) {
        const { id: _lid, createdAt: _createdAt, ...l } = layout;
        data.layout = l;
      }
      return Promise.resolve(data);
    },
  };
}

// Building source backed by the contract fixtures (BE-3.3): no network.
//
// The fixture groups candidates by address, but the API asks by coordinate, so every footprint is
// re-measured against the query point: `distanceM` and `containsAddressPoint` are computed here,
// not copied from the fixture.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import type { BuildingCandidate, GeoJsonPolygon } from '@roofit/contracts';
import { containsPoint, distanceToPolygonM } from './geo';
import type { BuildingProvider } from './types';

const require = createRequire(import.meta.url);

type FixtureGroup = { addressId: string; candidates: BuildingCandidate[] };
type FixtureBuilding = { id: string; footprint: GeoJsonPolygon; areaM2: number };

function loadBuildings(): FixtureBuilding[] {
  const path = require.resolve('@roofit/contracts/fixtures/buildings.json');
  const groups = JSON.parse(readFileSync(path, 'utf8')) as FixtureGroup[];
  const byId = new Map<string, FixtureBuilding>();
  for (const group of groups) {
    for (const c of group.candidates) {
      if (!byId.has(c.id)) byId.set(c.id, { id: c.id, footprint: c.footprint, areaM2: c.areaM2 });
    }
  }
  return [...byId.values()];
}

export function createFixtureBuildingProvider(
  buildings: FixtureBuilding[] = loadBuildings(),
): BuildingProvider {
  return {
    name: 'fixture',
    near(lat, lng, radiusM) {
      const items = buildings
        .map((b) => ({
          id: b.id,
          footprint: b.footprint,
          areaM2: b.areaM2,
          distanceM: distanceToPolygonM(lat, lng, b.footprint),
          containsAddressPoint: containsPoint(lat, lng, b.footprint),
        }))
        .filter((b) => b.distanceM <= radiusM)
        .sort((a, b) => a.distanceM - b.distanceM);
      return Promise.resolve(items);
    },
  };
}

// In-memory building source (BE-3.3): no network. It knows only the buildings it is given; by default
// none. `distanceM` and `containsAddressPoint` are computed against the query point.
import type { GeoJsonPolygon } from '@roofit/contracts';
import { containsPoint, distanceToPolygonM } from './geo';
import type { BuildingProvider } from './types';

type FixtureBuilding = { id: string; footprint: GeoJsonPolygon; areaM2: number };

export function createFixtureBuildingProvider(buildings: FixtureBuilding[] = []): BuildingProvider {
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

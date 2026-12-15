// Roof data when BUILDINGS=fixture (BE-4.2): there is no data source, so every building answers null
// and the request goes to needs_manual_review. Real roofs come from BUILDINGS=lod2 (BE-6.1).
import type { RoofDataProvider } from './types';

export function createFixtureRoofDataProvider(): RoofDataProvider {
  return {
    name: 'fixture',
    measure: () => Promise.resolve(null),
  };
}

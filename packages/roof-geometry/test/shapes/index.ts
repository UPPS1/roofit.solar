// Synthetic test roofs (roof-measurements.md §6). Exact geometry, real coordinates near Tartu.
// Expected values are derived independently in ../expected/generate.mjs (closed-form formulas).
//
// Local axes: x = east, y = north (EPSG:3301), origin ORIGIN, eave height EAVE_M above ground.
// All facet rings are open and counter-clockwise from above.
import type { RoofFacetInput, RoofModel, RoofObstacleInput, Vec3 } from '../../src/index';

export const ORIGIN = { x: 659000, y: 6473000 } as const;
export const EAVE_M = 3;
export const GROUND_Z = 34.5; // EH2000, arbitrary but realistic for Tartu

const tan = (deg: number) => Math.tan((deg * Math.PI) / 180);

function p(x: number, y: number, z: number): Vec3 {
  return { x: ORIGIN.x + x, y: ORIGIN.y + y, z };
}

function facet(id: string, ...vertices: Vec3[]): RoofFacetInput {
  return { id, vertices };
}

function model(facets: RoofFacetInput[], footprint: Vec3[], obstacles: RoofObstacleInput[] = []): RoofModel {
  return {
    facets,
    obstacles,
    footprint,
    groundZ: GROUND_Z,
    source: { provider: 'fixture', quality: 'high', capturedAt: null },
  };
}

/** gable-10x8-30: 10 m (east–west) × 8 m, ridge along x at y = 4, pitch 30°. F1 south, F2 north. */
export function gable10x8x30(): RoofModel {
  const h = EAVE_M + 4 * tan(30);
  return model(
    [
      facet('F1', p(0, 0, EAVE_M), p(10, 0, EAVE_M), p(10, 4, h), p(0, 4, h)),
      facet('F2', p(0, 4, h), p(10, 4, h), p(10, 8, EAVE_M), p(0, 8, EAVE_M)),
    ],
    [p(0, 0, 0), p(10, 0, 0), p(10, 8, 0), p(0, 8, 0)],
  );
}

/** hip-12x8-25: 12 m × 8 m, all facets 25°, ridge y = 4 from x = 4 to x = 8. F1 S, F2 E, F3 N, F4 W. */
export function hip12x8x25(): RoofModel {
  const h = EAVE_M + 4 * tan(25);
  return model(
    [
      facet('F1', p(0, 0, EAVE_M), p(12, 0, EAVE_M), p(8, 4, h), p(4, 4, h)),
      facet('F2', p(12, 0, EAVE_M), p(12, 8, EAVE_M), p(8, 4, h)),
      facet('F3', p(12, 8, EAVE_M), p(0, 8, EAVE_M), p(4, 4, h), p(8, 4, h)),
      facet('F4', p(0, 8, EAVE_M), p(0, 0, EAVE_M), p(4, 4, h)),
    ],
    [p(0, 0, 0), p(12, 0, 0), p(12, 8, 0), p(0, 8, 0)],
  );
}

/**
 * l-shape-valley: two gable wings, both 8 m wide, pitch 35°, equal ridge heights.
 * - Main wing 10 × 8 m: x 0..10, y 0..8, ridge along x at y = 4.
 * - Side wing 6 × 8 m: x 2..10, y −6..0 (flush with the main wing's east wall), ridge along y at x = 6,
 *   running from the south gable (y = −6) to the main ridge at (6, 4).
 * Valleys: (2, 0)→(6, 4) at the inside corner and (10, 0)→(6, 4) at the flush east corner.
 * The main south slope is split by the side wing into F2 (west part) and F3 (east triangle).
 */
export function lShapeValley(): RoofModel {
  const h = EAVE_M + 4 * tan(35);
  return model(
    [
      facet('F1', p(0, 4, h), p(10, 4, h), p(10, 8, EAVE_M), p(0, 8, EAVE_M)), // main north
      facet('F2', p(0, 0, EAVE_M), p(2, 0, EAVE_M), p(6, 4, h), p(0, 4, h)), // main south, west part
      facet('F3', p(10, 0, EAVE_M), p(10, 4, h), p(6, 4, h)), // main south, east triangle
      facet('F4', p(2, -6, EAVE_M), p(6, -6, h), p(6, 4, h), p(2, 0, EAVE_M)), // side wing west
      facet('F5', p(6, -6, h), p(10, -6, EAVE_M), p(10, 0, EAVE_M), p(6, 4, h)), // side wing east
    ],
    [p(0, 0, 0), p(2, 0, 0), p(2, -6, 0), p(10, -6, 0), p(10, 8, 0), p(0, 8, 0)],
  );
}

/** flat-15x10: 15 m × 10 m, single facet at 2° falling to the south. */
export function flat15x10(): RoofModel {
  const h = EAVE_M + 10 * tan(2);
  return model(
    [facet('F1', p(0, 0, EAVE_M), p(15, 0, EAVE_M), p(15, 10, h), p(0, 10, h))],
    [p(0, 0, 0), p(15, 0, 0), p(15, 10, 0), p(0, 10, 0)],
  );
}

/** gable-chimney: gable-10x8-30 plus a 0.6 × 0.6 m chimney centred at (5, 2) on the south facet F1. */
export function gableChimney(): RoofModel {
  const base = gable10x8x30();
  const zAt = (y: number) => EAVE_M + y * tan(30);
  const chimney: RoofObstacleInput = {
    id: 'O1',
    type: 'chimney',
    footprint: [p(4.7, 1.7, zAt(1.7)), p(5.3, 1.7, zAt(1.7)), p(5.3, 2.3, zAt(2.3)), p(4.7, 2.3, zAt(2.3))],
    heightM: 1.2,
  };
  return { ...base, obstacles: [chimney] };
}

export const SHAPES = {
  'gable-10x8-30': gable10x8x30,
  'hip-12x8-25': hip12x8x25,
  'l-shape-valley': lShapeValley,
  'flat-15x10': flat15x10,
  'gable-chimney': gableChimney,
} as const;

export type ShapeId = keyof typeof SHAPES;

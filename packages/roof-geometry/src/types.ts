// Internal roof model shared by the adapters (BE-5.6) and the measurement code (BE-5.2+).
// Not an API contract, but a stable public type: BE-API builds on it in BE-6.
// Glossary and units: docs/domain/roof-measurements.md.
import type { DataSource, ObstacleType } from '@roofit/contracts';

export type { DataSource, GeoJsonPolygon, ObstacleType, Position } from '@roofit/contracts';

/** Point in EPSG:3301 (L-EST97) metres. `z` = height above ground in metres. */
export type Vec3 = { x: number; y: number; z: number };

/** Plan-view point in EPSG:3301 metres. */
export type Vec2 = { x: number; y: number };

/** Data quality, same values as the contract (`DataSource.quality`). */
export type SourceQuality = DataSource['quality'];

/**
 * `roof` is the LOD2 building (and an eave recovered onto the same plane).
 * `cover` is an attached canopy. Panel layout skips covers unless the caller lists the facet.
 */
export type RoofFacetRole = 'roof' | 'cover';

/** One planar roof surface. Vertices form an open ring (first vertex not repeated), counter-clockwise from above. */
export type RoofFacetInput = {
  id: string;
  vertices: Vec3[];
  /** Defaults to `roof` when omitted. */
  role?: RoofFacetRole;
};

export type RoofObstacleInput = {
  id: string;
  type: ObstacleType;
  /** Open ring in plan view; `z` is the height of the base above ground. */
  footprint: Vec3[];
  heightM: number | null;
};

/** Where the model came from. Mirrors the contract `DataSource` with `capturedAt` always present. */
export type RoofModelSource = {
  /** Provider id, e.g. `fixture`, `lod2-ee`. */
  provider: string;
  quality: SourceQuality;
  /** ISO date (YYYY-MM-DD) when the source data was captured, if known. */
  capturedAt: string | null;
};

/** Input for `measureRoof`: everything known about one building's roof. */
export type RoofModel = {
  facets: RoofFacetInput[];
  obstacles: RoofObstacleInput[];
  /** Building footprint, open ring in plan view (z = 0). */
  footprint: Vec3[];
  /** Absolute ground height of the building in the source height system (EH2000), metres. */
  groundZ: number;
  source: RoofModelSource;
  /** False when vertex heights are not measured (→ default eave height, EAVE_HEIGHT_ESTIMATED). Default true. */
  heightsKnown?: boolean;
  /** False when the source cannot report obstacles at all, e.g. LOD2 (→ OBSTACLES_UNKNOWN). Default true. */
  obstaclesKnown?: boolean;
  /** True when the adapter already changed the source geometry, e.g. dropped holes (→ GEOMETRY_REPAIRED). */
  repaired?: boolean;
  /**
   * The footprint is concave and no canopy was recovered (→ PARTIAL_COVERAGE).
   * An eave strip does not clear it. Set by `completeRoof`.
   */
  partialCoverage?: boolean;
};

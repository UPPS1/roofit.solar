// @roofit/roof-geometry — pure TypeScript, no I/O. Owned by BE-geomeetria (BE-5).
// Public API is documented in README.md.

export * from './types';
export { EPSG_3301, toLocal, toWgs84 } from './projection';
export {
  FLAT_PITCH_DEG,
  GeometryError,
  MAX_FACET_PITCH_DEG,
  fitPlane,
  measureFacet,
  orientationOf,
  toContractFacet,
  type FacetMeasurement,
  type Orientation,
  type Plane,
} from './facet';
export {
  DEFAULT_EDGE_RULES,
  classifyEdges,
  toContractEdge,
  type EdgeRules,
  type EdgeType,
  type RoofEdge,
} from './edges';
export {
  DEFAULT_DRAINAGE_RULES,
  buildingHeights,
  computeDrainage,
  computeTotals,
  toContractDrainage,
  type DrainageResult,
  type DrainageRules,
  type GutterRunResult,
} from './drainage';
export {
  ensureCounterClockwise,
  facetToGeoJson,
  geoJsonToRing,
  isCounterClockwise,
  openRing,
  ringToGeoJson,
  signedArea2,
} from './geojson';

export {
  DEFAULT_MEASURE_RULES,
  analyzeRoof,
  distanceToRing,
  linkObstacle,
  measureRoof,
  repairRing,
  selfIntersects,
  type MeasureRules,
  type RoofAnalysis,
  type RoofMeasurementResult,
} from './measure';
export {
  LOD2_PROVIDER,
  lod2ToRoofModel,
  parseLod2CityGml,
  type Lod2Building,
  type Lod2Options,
} from './adapters/lod2-ee';
export {
  completeRoof,
  type CompleteRoofEvidence,
  type CompleteRoofReport,
  type CompletionPoint,
  type RoofedAreaInput,
} from './complete-roof';
export {
  BASE_SPECIFIC_YIELD,
  DEFAULT_SETBACKS,
  SIMPLE_PRODUCTION_ASSUMPTIONS,
  layoutPanels,
  simpleSpecificYield,
  type LayoutInput,
  type LayoutOptions,
  type PanelLayoutResult,
} from './layout';

/** Area of a simple polygon in plan view (shoelace formula), square metres. */
export function polygonAreaM2(points: ReadonlyArray<readonly [number, number]>): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i]!;
    const [x2, y2] = points[(i + 1) % points.length]!;
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}
// Roadmap A2: camera pose of an oblique aerial photo
export {
  focalOf,
  homography,
  perturb,
  poseAtHeight,
  poseFromGroundCorners,
  poseFromGroundHomography,
  projectPoint,
  refinePoseOnPoints,
  rodrigues,
  viewOf,
  type CameraPose,
  type GroundCornersLocal,
  type PointPair,
  type PoseDelta,
} from './oblique-pose';
export {
  downscale,
  edgeCost,
  edgeDistanceMap,
  nelderMead,
  refinePoseOnEdges,
  visibleRoofSegments,
  type DistanceMap,
  type EdgeRefinement,
  type GrayImage,
  type ImageView,
  type Segment3,
} from './oblique-refine';
export {
  FOUND_GREEN_SHARE,
  MISSING_GREEN_SHARE,
  roofSamples,
  searchHouse,
  shiftPose,
  vegetationShare,
  type HouseSearch,
  type RgbImage,
} from './oblique-search';
// Domain rule §3.6: equal gable slopes unless a signal says otherwise
export { equalizeGables, GABLE_SYMMETRY, type GableChange } from './gable-symmetry';
export {
  EAVE_OVERHANG,
  estimateOverhang,
  withOverhangs,
  type BuildingRegisterAreas,
  type OverhangEstimate,
  type OverhangSource,
} from './overhang';

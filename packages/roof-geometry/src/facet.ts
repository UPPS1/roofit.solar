// Facet measurements: plane fit, pitch, azimuth, orientation, plan and sloped area.
// Rules: docs/domain/roof-measurements.md §3.1.
import type { Facet } from '@roofit/contracts';
import { facetToGeoJson, openRing, signedArea2 } from './geojson';
import type { RoofFacetInput, Vec3 } from './types';

export type Orientation = Facet['orientation'];

/** Pitch below this is `FLAT` (roof-measurements.md §1, §3.1). */
export const FLAT_PITCH_DEG = 5;

/** Steeper than this is treated as a wall, not a roof facet. */
export const MAX_FACET_PITCH_DEG = 89.5;

/** Tolerance for threshold comparisons (degrees or m²). */
export const THRESHOLD_EPS = 1e-9;

const RAD = Math.PI / 180;
const COMPASS: Orientation[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** Least-squares plane `z = a·x + b·y + c` (EPSG:3301 metres). */
export type Plane = { a: number; b: number; c: number };

export type FacetMeasurement = {
  id: string;
  pitchDeg: number;
  /** Downslope direction, 0 = north, clockwise, [0, 360). 0 when the facet is exactly horizontal. */
  azimuthDeg: number;
  orientation: Orientation;
  areaPlanM2: number;
  areaSlopedM2: number;
  plane: Plane;
  /** Root-mean-square vertical distance of the vertices from the fitted plane, metres. */
  planeRmsM: number;
};

/** Unusable geometry. BE-6 maps it to the contract error code `GEOMETRY_INVALID` (→ needs_manual_review). */
export class GeometryError extends Error {
  readonly code = 'GEOMETRY_INVALID' as const;
  constructor(message: string) {
    super(message);
    this.name = 'GeometryError';
  }
}

/** Fits `z = a·x + b·y + c` to the vertices by least squares (coordinates centred for stability). */
export function fitPlane(vertices: ReadonlyArray<Vec3>): Plane {
  const n = vertices.length;
  if (n < 3) throw new GeometryError(`plane fit needs at least 3 vertices, got ${n}`);
  let mx = 0;
  let my = 0;
  let mz = 0;
  for (const v of vertices) {
    mx += v.x;
    my += v.y;
    mz += v.z;
  }
  mx /= n;
  my /= n;
  mz /= n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  let sxz = 0;
  let syz = 0;
  for (const v of vertices) {
    const dx = v.x - mx;
    const dy = v.y - my;
    const dz = v.z - mz;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
    sxz += dx * dz;
    syz += dy * dz;
  }
  const det = sxx * syy - sxy * sxy;
  // Relative test: collinear plan points make the system singular.
  if (!(Math.abs(det) > 1e-12 * Math.max(1, sxx * syy))) {
    throw new GeometryError('vertices are collinear in plan view; plane is undefined');
  }
  const a = (sxz * syy - syz * sxy) / det;
  const b = (syz * sxx - sxz * sxy) / det;
  return { a, b, c: mz - a * mx - b * my };
}

/** 8-point compass sector of an azimuth, or `FLAT` below `flatPitchDeg`. */
export function orientationOf(
  azimuthDeg: number,
  pitchDeg: number,
  flatPitchDeg = FLAT_PITCH_DEG,
): Orientation {
  // tolerance: a facet built at exactly the threshold must not flip on floating-point noise
  if (pitchDeg < flatPitchDeg - THRESHOLD_EPS) return 'FLAT';
  return COMPASS[Math.round(azimuthDeg / 45) % 8]!;
}

/** Measures one facet (§3.1). Throws `GeometryError` for degenerate or vertical facets. */
export function measureFacet(facet: RoofFacetInput, flatPitchDeg = FLAT_PITCH_DEG): FacetMeasurement {
  const vertices = openRing(facet.vertices);
  for (const v of vertices) {
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) {
      throw new GeometryError(`facet ${facet.id}: non-finite vertex`);
    }
  }
  const plane = fitPlane(vertices);
  const slope = Math.hypot(plane.a, plane.b);
  const pitchDeg = Math.atan(slope) / RAD;
  if (pitchDeg > MAX_FACET_PITCH_DEG) {
    throw new GeometryError(`facet ${facet.id}: pitch ${pitchDeg.toFixed(1)}° is a wall, not a roof facet`);
  }
  // Downslope = −∇z = (−a, −b) in (east, north); azimuth from north, clockwise.
  const azimuthDeg = slope === 0 ? 0 : (Math.atan2(-plane.a, -plane.b) / RAD + 360) % 360;
  const areaPlanM2 = Math.abs(signedArea2(vertices)) / 2;
  if (!(areaPlanM2 > 0)) throw new GeometryError(`facet ${facet.id}: zero plan area`);
  let sq = 0;
  for (const v of vertices) sq += (plane.a * v.x + plane.b * v.y + plane.c - v.z) ** 2;
  return {
    id: facet.id,
    pitchDeg,
    azimuthDeg,
    orientation: orientationOf(azimuthDeg, pitchDeg, flatPitchDeg),
    areaPlanM2,
    areaSlopedM2: areaPlanM2 / Math.cos(pitchDeg * RAD),
    plane,
    planeRmsM: Math.sqrt(sq / vertices.length),
  };
}

/** Facet in the API contract shape (`Facet`), including CC-1 `vertexHeightsM`. Values are not rounded. */
export function toContractFacet(facet: RoofFacetInput, m: FacetMeasurement): Facet {
  const { polygon, vertexHeightsM } = facetToGeoJson(facet.vertices);
  return {
    id: m.id,
    polygon,
    pitchDeg: m.pitchDeg,
    azimuthDeg: m.azimuthDeg,
    orientation: m.orientation,
    areaPlanM2: m.areaPlanM2,
    areaSlopedM2: m.areaSlopedM2,
    vertexHeightsM,
  };
}

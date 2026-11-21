// One LOD2 CityGML building → a row of lod2_buildings (BE-6.1).
import type { GeoJsonPolygon } from '@roofit/contracts';
import {
  GeometryError,
  lod2ToRoofModel,
  parseLod2CityGml,
  ringToGeoJson,
  signedArea2,
  type Vec2,
} from '@roofit/roof-geometry';

export type Lod2BuildingRecord = {
  id: string;
  ehrCode: string | null;
  adsOid: string | null;
  etakId: string | null;
  gmlId: string | null;
  alsYear: string | null;
  lod2Modified: string | null;
  footprint: GeoJsonPolygon;
  areaM2: number;
  centerX: number;
  centerY: number;
  cityGml: string;
  source: string;
};

/** API building id: `ehr-<EHR code>`, or `lod2-<gml id>` when the building has no EHR code. */
export function lod2BuildingId(ehrCode: string | null, gmlId: string | null): string | null {
  if (ehrCode) return `ehr-${ehrCode}`;
  if (gmlId) return `lod2-${gmlId}`;
  return null;
}

/** Plan-view bounding rectangle: footprint of last resort for a building whose roof is unusable. */
function boundingRing(points: Vec2[]): Vec2[] {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

/**
 * Builds the database row for one `bldg:Building` element. The footprint is the LOD2 ground surface
 * (the same source as the roof, ADR 0001). A building whose roof the adapter refuses still gets a row
 * with its bounding rectangle, so the customer can pick it and the request goes to manual review.
 * Returns null when the element cannot be used at all (no id, no geometry).
 */
export function lod2Record(cityGml: string, source: string): Lod2BuildingRecord | null {
  let building;
  try {
    building = parseLod2CityGml(cityGml);
  } catch (err) {
    if (err instanceof GeometryError) return null;
    throw err;
  }
  const id = lod2BuildingId(building.ehrCode, building.gmlId);
  if (id === null) return null;

  let ring: Vec2[];
  try {
    // asOf only affects the quality flag, which is not stored here
    ring = lod2ToRoofModel(building, { asOf: '2000-01-01' }).footprint;
  } catch (err) {
    if (!(err instanceof GeometryError)) throw err;
    ring = boundingRing(building.surfaces.flat());
  }
  const centerX = ring.reduce((s, p) => s + p.x, 0) / ring.length;
  const centerY = ring.reduce((s, p) => s + p.y, 0) / ring.length;

  return {
    id,
    ehrCode: building.ehrCode,
    adsOid: building.adsOid,
    etakId: building.etakId,
    gmlId: building.gmlId,
    alsYear: building.alsYear,
    lod2Modified: building.lod2Modified,
    footprint: ringToGeoJson(ring),
    areaM2: Math.abs(signedArea2(ring)) / 2,
    centerX,
    centerY,
    cityGml,
    source,
  };
}

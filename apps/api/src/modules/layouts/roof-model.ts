// The roof model behind a stored measurement, for recomputing its layout (BE-6.3).
//
// A LOD2 measurement keeps its CityGML in `raw` (BE-6.1): parsing it again gives exactly the model
// that was measured. Any other measurement (fixture data) is rebuilt from its contract shape: facet
// polygons with `vertexHeightsM` (CC-1), obstacle polygons and the building footprint. Layout only
// needs the facets in 3D and obstacles in plan view, so the rebuilt model lays out the same panels.
import type { RoofMeasurement as RoofMeasurementDto } from '@roofit/contracts';
import {
  geoJsonToRing,
  lod2ToRoofModel,
  toLocal,
  type GeoJsonPolygon,
  type RoofModel,
  type Vec3,
} from '@roofit/roof-geometry';
import { withRoofCompletion } from '../../completion/apply';
import type { Db } from '../../db';
import { ConflictError } from '../../errors';
import type { RoofMeasurement } from '../../generated/prisma/client';
import { toMeasurement } from '../roof-requests/mapper';

type Lod2Raw = { provider: 'lod2-ee'; cityGml: string; buildingId?: string; alsYear?: string | null };
const isLod2Raw = (raw: unknown): raw is Lod2Raw =>
  typeof raw === 'object' &&
  raw !== null &&
  (raw as { provider?: unknown }).provider === 'lod2-ee' &&
  typeof (raw as { cityGml?: unknown }).cityGml === 'string';

/** Exterior ring with one height per position (the closing position repeats the first). */
function ring3d(polygon: GeoJsonPolygon, heights: number[]): Vec3[] | null {
  const outer = polygon.coordinates[0] ?? [];
  if (heights.length !== outer.length || outer.length < 4) return null;
  return outer.slice(0, -1).map((p, i) => ({ ...toLocal(p), z: heights[i]! }));
}

export function roofModelFromMeasurement(m: Omit<RoofMeasurementDto, 'id'>): RoofModel {
  const facets = m.facets.map((f) => {
    const vertices = f.vertexHeightsM ? ring3d(f.polygon, f.vertexHeightsM) : null;
    if (vertices === null) {
      throw new ConflictError(
        `Tahul ${f.id} puuduvad tippude kõrgused: paigutuse arvutamiseks mõõda katus uuesti`,
        'MEASUREMENT_INCOMPLETE',
      );
    }
    return { id: f.id, vertices };
  });
  return {
    facets,
    obstacles: m.obstacles.map((o) => ({
      id: o.id,
      type: o.type,
      footprint: geoJsonToRing(o.polygon),
      heightM: o.heightM,
    })),
    footprint: geoJsonToRing(m.building.footprint),
    groundZ: 0,
    source: {
      provider: m.source.provider,
      quality: m.source.quality,
      capturedAt: m.source.capturedAt ?? null,
    },
    heightsKnown: !m.building.eaveHeightEstimated,
    obstaclesKnown: !m.warnings.some((w) => w.code === 'OBSTACLES_UNKNOWN'),
  };
}

/** The model a stored measurement was made from. Re-applies roof completion when the switch is on. */
export async function roofModelFor(row: RoofMeasurement, db: Db): Promise<RoofModel> {
  if (isLod2Raw(row.raw)) {
    const model = lod2ToRoofModel(row.raw.cityGml, {
      asOf: row.measuredAt.toISOString().slice(0, 10),
      equalGables: false,
    });
    if (!row.raw.buildingId) return model;
    return withRoofCompletion(db, model, {
      buildingId: row.raw.buildingId,
      cityGml: row.raw.cityGml,
      alsYear: row.raw.alsYear ?? null,
    });
  }
  return roofModelFromMeasurement(toMeasurement(row));
}

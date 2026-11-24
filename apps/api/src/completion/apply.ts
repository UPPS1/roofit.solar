// ROOF_COMPLETION=1: add eaves and canopies that LOD2 cut off at the ETAK wall.
// Off by default. A missing LAZ tile leaves the LOD2 model unchanged (no download here).
import {
  completeRoof,
  equalizeGables,
  geoJsonToRing,
  measureRoof,
  type RoofModel,
} from '@roofit/roof-geometry';
import type { Db } from '../db';
import { loadOutsidePoints } from '../lidar/outside-points';
import { createLod2Repo } from '../lod2/repo';
import { createRoofedAreaRepo } from '../roofed-areas/repo';

export type CompletionSource = {
  buildingId: string;
  cityGml: string;
  alsYear: string | null;
};

export function roofCompletionEnabled(): boolean {
  const value = process.env.ROOF_COMPLETION;
  return value === '1' || value === 'true';
}

function centre(model: RoofModel): { x: number; y: number } {
  const ring = model.footprint;
  const n = Math.max(1, ring.length);
  return {
    x: ring.reduce((s, p) => s + p.x, 0) / n,
    y: ring.reduce((s, p) => s + p.y, 0) / n,
  };
}

function asRing(value: unknown): { x: number; y: number }[] | null {
  if (!Array.isArray(value)) return null;
  const ring: { x: number; y: number }[] = [];
  for (const point of value) {
    if (!Array.isArray(point) || point.length < 2) return null;
    const x = Number(point[0]);
    const y = Number(point[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    ring.push({ x, y });
  }
  return ring.length >= 3 ? ring : null;
}

/**
 * The LOD2 model, plus accepted outside pieces when the switch is on, then equal gable slopes
 * (roof-measurements.md §3.6). Pass the model parsed with `equalGables: false`: the completion compares
 * the roof with the laser points, and a slope already cut back would leave a strip it fills in.
 */
export async function withRoofCompletion(
  db: Db,
  model: RoofModel,
  source: CompletionSource,
): Promise<RoofModel> {
  return withEqualGables(await completed(db, model, source));
}

function withEqualGables(model: RoofModel): RoofModel {
  const equal = equalizeGables(model);
  return equal.changes.length > 0 ? { ...equal.model, repaired: true } : model;
}

async function completed(db: Db, model: RoofModel, source: CompletionSource): Promise<RoofModel> {
  if (!roofCompletionEnabled()) return model;
  try {
    const { x, y } = centre(model);
    const neighbors = await createLod2Repo(db).findNear(x, y, 60);
    const areas = await createRoofedAreaRepo(db).findNear(x, y, 20);
    const points = await loadOutsidePoints({
      buildingId: source.buildingId,
      cityGml: source.cityGml,
      eastM: x,
      northM: y,
      alsYear: source.alsYear,
    });
    const flight = source.alsYear?.includes('madal') ? 'madal' : 'tava';
    const { model: completed } = completeRoof(model, {
      points: points ?? [],
      flight,
      neighbors: neighbors.filter((n) => n.id !== source.buildingId).map((n) => geoJsonToRing(n.footprint)),
      roofedAreas: areas.flatMap((area) => {
        const ring = asRing(area.ring);
        return ring ? [{ id: area.id, ring }] : [];
      }),
    });
    // A piece that makes the roof unmeasurable (e.g. a facet touching itself) drops the completion,
    // not the measurement: the LOD2 roof alone is what was measured before the laser tile was there.
    measureRoof(completed);
    return completed;
  } catch {
    return model;
  }
}

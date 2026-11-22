// Shelter plan from an orthophoto pixel box. Height comes from the facade when the photo shows it.
// A box whose centre already sits on an LOD2 facet is the roof itself, not an added canopy.
import type { GeoJsonPolygon } from '@roofit/contracts';
import { geoJsonToRing, toLocal, type Vec2 } from '@roofit/roof-geometry';
import {
  createMaaametOrthophoto,
  frameAround,
  fromPixel,
  type PixelFrame,
} from '../providers/imagery/orthophoto';
import type { FacadeShelter, FacadeWall } from './types';
import { edgeKeyOf } from './walls';

const SHELTER_FRAME = { marginM: 8, maxPx: 1024, minMPerPx: 0.08 } as const;

export type ShelterPhoto = {
  jpeg: Buffer;
  frame: PixelFrame;
  facetRings: Vec2[][];
};

/** Orthophoto around the building. Null when the footprint is missing or the map service does not answer. */
export async function loadShelterPhoto(measurement: {
  building?: { footprint?: GeoJsonPolygon };
  facets?: { polygon?: GeoJsonPolygon }[];
}): Promise<ShelterPhoto | null> {
  const footprint = measurement.building?.footprint;
  if (!footprint) return null;
  try {
    const facetRings = (measurement.facets ?? []).flatMap((facet) => {
      if (!facet.polygon) return [];
      try {
        return [geoJsonToRing(facet.polygon).map(({ x, y }) => ({ x, y }))];
      } catch {
        return [];
      }
    });
    const foot = geoJsonToRing(footprint).map(({ x, y }) => ({ x, y }));
    const frame = frameAround([foot, ...facetRings].flat(), SHELTER_FRAME);
    const jpeg = await createMaaametOrthophoto().fetch(frame);
    return { jpeg, frame, facetRings };
  } catch {
    return null;
  }
}

export type ShelterMark = {
  wallId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  heightM?: number;
};

function pointInRing(point: Vec2, ring: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    const straddles = a.y > point.y !== b.y > point.y;
    if (straddles && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function cornersOf(frame: PixelFrame, mark: ShelterMark): Vec2[] {
  return [
    fromPixel(frame, mark.x, mark.y),
    fromPixel(frame, mark.x + mark.w, mark.y),
    fromPixel(frame, mark.x + mark.w, mark.y + mark.h),
    fromPixel(frame, mark.x, mark.y + mark.h),
  ];
}

/**
 * Places `mark` on `wallId` when the box touches that wall and is not already a roof facet.
 * `facadeHeightM` wins over the mark's own height.
 */
export function shelterFromOrthophoto(
  mark: ShelterMark,
  frame: PixelFrame,
  walls: readonly FacadeWall[],
  facetRings: readonly (readonly Vec2[])[],
  facadeHeightM?: number,
): FacadeShelter | null {
  const wall = walls.find((w) => w.id === mark.wallId);
  if (!wall || !(mark.w > 1) || !(mark.h > 1)) return null;
  const corners = cornersOf(frame, mark);
  const center = {
    x: corners.reduce((s, p) => s + p.x, 0) / 4,
    y: corners.reduce((s, p) => s + p.y, 0) / 4,
  };
  if (facetRings.some((ring) => ring.length >= 3 && pointInRing(center, ring))) return null;

  const a = toLocal(wall.start);
  const b = toLocal(wall.end);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.8) return null;
  const ux = dx / length;
  const uy = dy / length;
  let nx = -uy;
  let ny = ux;
  const signed = (p: Vec2) => (p.x - a.x) * nx + (p.y - a.y) * ny;
  if (signed(center) < 0) {
    nx = -nx;
    ny = -ny;
  }
  const along = corners.map((p) => ((p.x - a.x) * ux + (p.y - a.y) * uy) / length);
  const depth = Math.max(...corners.map((p) => (p.x - a.x) * nx + (p.y - a.y) * ny));
  const gap = Math.min(...corners.map((p) => Math.abs((p.x - a.x) * nx + (p.y - a.y) * ny)));
  if (depth < 0.4 || depth > 8 || gap > 3) return null;

  const heightM = facadeHeightM ?? (typeof mark.heightM === 'number' ? mark.heightM : undefined);
  if (heightM === undefined || heightM < 1.2 || heightM > wall.heightM + 0.05) return null;

  const minT = Math.min(...along);
  const maxT = Math.max(...along);
  const width = ((maxT - minT) * length) / wall.lengthM;
  const centerAlong = (minT + maxT) / 2;
  if (width < 0.05 || width > 0.98 || centerAlong < -0.05 || centerAlong > 1.05) return null;

  return {
    wallId: wall.id,
    edgeKey: edgeKeyOf(wall.start, wall.end),
    centerAlong: Math.min(1 - width / 2, Math.max(width / 2, centerAlong)),
    width: Math.round(width * 1000) / 1000,
    depthM: Math.round(depth * 100) / 100,
    heightM: Math.round(Math.min(heightM, wall.heightM) * 100) / 100,
  };
}

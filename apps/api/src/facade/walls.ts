// Exterior walls from the same edges the 3D view extrudes: a facet edge used once.
import type { FacadeOpening, FacadeWall } from './types';

export type FacetLike = {
  id?: string;
  polygon?: { coordinates?: number[][][] };
  vertexHeightsM?: number[];
};

export type EdgeLike = {
  type?: string;
  facetIds?: string[];
  line?: { coordinates?: number[][] };
};

type LonLat = [number, number];

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

const point = (p: number[]): LonLat | null =>
  typeof p[0] === 'number' && typeof p[1] === 'number' && Number.isFinite(p[0]) && Number.isFinite(p[1])
    ? [p[0], p[1]]
    : null;

const edgeKey = (a: LonLat, b: LonLat): string => {
  const ka = `${a[0].toFixed(7)},${a[1].toFixed(7)}`;
  const kb = `${b[0].toFixed(7)},${b[1].toFixed(7)}`;
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
};

function closedRing(polygon: FacetLike['polygon']): LonLat[] {
  const raw = polygon?.coordinates?.[0] ?? [];
  const ring: LonLat[] = [];
  for (const p of raw) {
    const ll = point(p);
    if (ll) ring.push(ll);
  }
  if (ring.length < 2) return [];
  const a = ring[0]!;
  const b = ring[ring.length - 1]!;
  if (Math.abs(a[0] - b[0]) > 1e-9 || Math.abs(a[1] - b[1]) > 1e-9) ring.push(a);
  return ring;
}

function metres(a: LonLat, b: LonLat, lat0: number): { east: number; north: number; length: number } {
  const mLat = 111_320;
  const mLon = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  const east = (b[0] - a[0]) * mLon;
  const north = (b[1] - a[1]) * mLat;
  return { east, north, length: Math.hypot(east, north) };
}

export function facingLabel(deg: number): string {
  const i = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return COMPASS[i]!;
}

const pointKey = (p: LonLat) => `${p[0].toFixed(7)},${p[1].toFixed(7)}`;

/**
 * Vertical faces only: one rectangle under each eave, and one under each gable
 * up to the eave line. A rake is not a wall an opening can sit on.
 */
function verticalFaces(facets: FacetLike[], edges: EdgeLike[], limit: number): FacadeWall[] {
  const heightOf = new Map<string, number>();
  const samples: LonLat[] = [];
  for (const facet of facets) {
    const ring = closedRing(facet.polygon);
    const heights = facet.vertexHeightsM ?? [];
    for (let i = 0; i < ring.length - 1; i++) {
      const key = pointKey(ring[i]!);
      const h = heights[i] ?? 0;
      const prev = heightOf.get(key);
      heightOf.set(key, prev === undefined ? h : Math.min(prev, h));
      samples.push(ring[i]!);
    }
  }
  if (samples.length === 0) return [];
  let lon = 0;
  let lat = 0;
  for (const p of samples) {
    lon += p[0];
    lat += p[1];
  }
  const center: LonLat = [lon / samples.length, lat / samples.length];
  const lat0 = center[1];
  const ends = (edge: EdgeLike): [LonLat, LonLat] | null => {
    const raw = edge.line?.coordinates ?? [];
    const a = raw[0] ? point(raw[0]) : null;
    const b = raw[1] ? point(raw[1]) : null;
    return a && b ? [a, b] : null;
  };
  const draft: { start: LonLat; end: LonLat; heightM: number }[] = [];
  for (const edge of edges) {
    if (edge.type !== 'eave') continue;
    const pair = ends(edge);
    if (!pair) continue;
    const [start, end] = pair;
    const heightM = ((heightOf.get(pointKey(start)) ?? 0) + (heightOf.get(pointKey(end)) ?? 0)) / 2;
    if (metres(start, end, lat0).length < 0.8 || heightM < 1.5) continue;
    draft.push({ start, end, heightM });
  }

  const rakesAt = new Map<string, LonLat[]>();
  for (const edge of edges) {
    if (edge.type !== 'rake') continue;
    const pair = ends(edge);
    if (!pair) continue;
    for (const [here, other] of [
      [pair[0], pair[1]],
      [pair[1], pair[0]],
    ] as const) {
      const key = pointKey(here);
      const list = rakesAt.get(key);
      if (list) list.push(other);
      else rakesAt.set(key, [other]);
    }
  }
  for (const [apexKey, feet] of rakesAt) {
    if (feet.length !== 2) continue;
    const apexH = heightOf.get(apexKey) ?? 0;
    const [footA, footB] = feet;
    if (!footA || !footB) continue;
    const h0 = heightOf.get(pointKey(footA)) ?? 0;
    const h1 = heightOf.get(pointKey(footB)) ?? 0;
    if (apexH < h0 + 0.4 || apexH < h1 + 0.4) continue;
    const heightM = (h0 + h1) / 2;
    if (metres(footA, footB, lat0).length < 0.8 || heightM < 1.5) continue;
    draft.push({ start: footA, end: footB, heightM });
  }

  return labelWalls(
    draft.map((wall) => ({ ...wall, h0: wall.heightM, h1: wall.heightM })),
    center,
    limit,
  );
}

/** Longest exterior walls, capped so the prompt stays small. */
const isCover = (id: string | undefined) => typeof id === 'string' && /^C\d+$/.test(id);

export function exteriorWalls(all: FacetLike[], allEdges: EdgeLike[] = [], limit = 16): FacadeWall[] {
  // covers (C1, C2, … from the roof completion: a carport, a boat shelter) stand on posts, no walls;
  // where a cover meets the house, the house's own edge is the wall
  const facets = all.filter((f) => !isCover(f.id));
  const edges = allEdges.filter((e) => !(e.facetIds?.length && e.facetIds.every(isCover)));
  if (edges.length > 0) return verticalFaces(facets, edges, limit);
  const use = new Map<string, { count: number; start: LonLat; end: LonLat; h0: number; h1: number }>();
  const samples: LonLat[] = [];

  for (const facet of facets) {
    const ring = closedRing(facet.polygon);
    const heights = facet.vertexHeightsM ?? [];
    for (let i = 0; i < ring.length - 1; i++) {
      const start = ring[i]!;
      const end = ring[i + 1]!;
      samples.push(start);
      const key = edgeKey(start, end);
      const prev = use.get(key);
      if (prev) prev.count += 1;
      else use.set(key, { count: 1, start, end, h0: heights[i] ?? 0, h1: heights[i + 1] ?? 0 });
    }
  }
  if (samples.length === 0) return [];

  let lon = 0;
  let lat = 0;
  for (const p of samples) {
    lon += p[0];
    lat += p[1];
  }
  const center: LonLat = [lon / samples.length, lat / samples.length];

  const walls = [...use.values()].flatMap((edge) => (edge.count === 1 ? [edge] : []));
  return labelWalls(walls, center, limit);
}

function labelWalls(
  edges: { start: LonLat; end: LonLat; h0: number; h1: number }[],
  center: LonLat,
  limit: number,
): FacadeWall[] {
  const lat0 = center[1];
  const walls: FacadeWall[] = [];
  for (const edge of edges) {
    const span = metres(edge.start, edge.end, lat0);
    const heightM = (edge.h0 + edge.h1) / 2;
    if (span.length < 0.8 || heightM < 1.5) continue;
    const mid: LonLat = [(edge.start[0] + edge.end[0]) / 2, (edge.start[1] + edge.end[1]) / 2];
    const toCenter = metres(mid, center, lat0);
    const left = { east: -span.north, north: span.east };
    const right = { east: span.north, north: -span.east };
    const outward = left.east * toCenter.east + left.north * toCenter.north < 0 ? left : right;
    const facingDeg = (Math.atan2(outward.east, outward.north) * 180) / Math.PI;
    walls.push({
      id: '',
      start: edge.start,
      end: edge.end,
      lengthM: Math.round(span.length * 100) / 100,
      heightM: Math.round(heightM * 100) / 100,
      facingDeg: Math.round(((facingDeg % 360) + 360) % 360),
      openings: [],
      accuracy: 'approximate',
    });
  }
  walls.sort((a, b) => b.lengthM - a.lengthM || a.facingDeg - b.facingDeg);
  return walls.slice(0, limit).map((w, i) => ({ ...w, id: `${facingLabel(w.facingDeg)}-${i + 1}` }));
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Keeps an opening on the wall. A bad fraction is shrunk, not rejected. */
export function clampOpening(raw: {
  kind?: unknown;
  centerAlong?: unknown;
  width?: unknown;
  sill?: unknown;
  height?: unknown;
}): FacadeOpening | null {
  const kind = raw.kind === 'door' ? 'door' : raw.kind === 'window' ? 'window' : null;
  if (!kind) return null;
  const width = clamp(typeof raw.width === 'number' ? raw.width : 0, 0.03, 0.85);
  const height = clamp(typeof raw.height === 'number' ? raw.height : 0, 0.04, 0.95);
  if (width < 0.03 || height < 0.04) return null;
  const centerAlong = clamp(
    typeof raw.centerAlong === 'number' ? raw.centerAlong : 0.5,
    width / 2,
    1 - width / 2,
  );
  const sill =
    kind === 'door' ? 0 : clamp(typeof raw.sill === 'number' ? raw.sill : 0.3, 0, Math.max(0, 1 - height));
  return { kind, centerAlong, width, height, sill };
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export function wallColor(value: unknown, fallback = '#dedbd2'): string {
  return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : fallback;
}

/** Same key the 3D view builds from `vertexKey` (`toFixed(8)` on lon, lat). */
export function edgeKeyOf(start: readonly number[], end: readonly number[]): string {
  const key = (p: readonly number[]) => `${(p[0] ?? 0).toFixed(8)},${(p[1] ?? 0).toFixed(8)}`;
  return [key(start), key(end)].sort().join('|');
}

export function eaveMetres(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.round(clamp(value, 0, 1.2) * 100) / 100;
}

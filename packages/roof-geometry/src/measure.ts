// measureRoof: RoofModel → RoofMeasurement (contract shape, without id / measuredAt).
// Input repair, obstacle-to-facet linking and warnings: roof-measurements.md §4–§5.
import type { Obstacle, RoofMeasurement, Warning, WarningCode } from '@roofit/contracts';
import {
  DEFAULT_DRAINAGE_RULES,
  buildingHeights,
  computeDrainage,
  computeTotals,
  toContractDrainage,
} from './drainage';
import type { DrainageRules } from './drainage';
import { DEFAULT_EDGE_RULES, classifyEdges, toContractEdge, type EdgeRules, type RoofEdge } from './edges';
import {
  FLAT_PITCH_DEG,
  GeometryError,
  THRESHOLD_EPS,
  measureFacet,
  toContractFacet,
  type FacetMeasurement,
} from './facet';
import { ensureCounterClockwise, openRing, ringToGeoJson } from './geojson';
import type { RoofFacetInput, RoofModel, RoofObstacleInput, Vec2, Vec3 } from './types';

export type MeasureRules = {
  flatPitchDeg: number;
  /** §5 STEEP_FACET: facet steeper than this. */
  steepFacetDeg: number;
  /** §5 SMALL_FACET: facet sloped area below this (m²). */
  smallFacetM2: number;
  /** Consecutive vertices closer than this (3D) are duplicates and are merged. */
  duplicateVertexM: number;
  /**
   * An outer edge of a FLAT facet whose midpoint is inside the building footprint and farther than this
   * (plan view) from its outline belongs to a raised flat part or rooftop structure and becomes a `wall`.
   * Pitched eaves and edges outside the footprint (overhangs, canopies) stay eaves.
   */
  eaveFootprintToleranceM: number;
  edges: Partial<EdgeRules>;
  drainage: Partial<DrainageRules>;
};

export const DEFAULT_MEASURE_RULES: MeasureRules = {
  flatPitchDeg: FLAT_PITCH_DEG,
  steepFacetDeg: 60,
  smallFacetM2: 2,
  duplicateVertexM: DEFAULT_EDGE_RULES.vertexToleranceM,
  eaveFootprintToleranceM: 1,
  edges: {},
  drainage: {},
};

/** `RoofMeasurement` without the fields the API assigns (`id`, `measuredAt`). */
export type RoofMeasurementResult = Omit<RoofMeasurement, 'id' | 'measuredAt'>;

const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * Cleans one ring: drops a closing duplicate (normal), merges duplicate consecutive vertices and
 * removes zero-width spikes (A → B → A). Returns whether anything beyond the closing vertex changed.
 */
export function repairRing(
  ring: ReadonlyArray<Vec3>,
  tol = DEFAULT_MEASURE_RULES.duplicateVertexM,
): {
  ring: Vec3[];
  repaired: boolean;
} {
  for (const v of ring) {
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) {
      throw new GeometryError('non-finite vertex');
    }
  }
  let out = openRing(ring);
  let repaired = false;
  let changed = true;
  while (changed && out.length >= 3) {
    changed = false;
    // duplicates (including a near-closing vertex)
    for (let i = 0; i < out.length; i++) {
      const a = out[i]!;
      const b = out[(i + 1) % out.length]!;
      if (dist(a, b) < tol) {
        out = out.filter((_, k) => k !== (i + 1) % out.length);
        repaired = changed = true;
        break;
      }
    }
    if (changed) continue;
    // spikes: previous and next vertex coincide
    for (let i = 0; i < out.length; i++) {
      const prev = out[(i - 1 + out.length) % out.length]!;
      const next = out[(i + 1) % out.length]!;
      if (dist(prev, next) < tol) {
        const drop = new Set([i, (i + 1) % out.length]);
        out = out.filter((_, k) => !drop.has(k));
        repaired = changed = true;
        break;
      }
    }
  }
  if (out.length < 3) throw new GeometryError('ring has fewer than 3 distinct vertices');
  if (selfIntersects(out)) throw new GeometryError('ring is self-intersecting');
  return { ring: ensureCounterClockwise(out), repaired };
}

function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o = (p: Vec2, q: Vec2, r: Vec2) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Proper crossing of two non-adjacent edges in plan view. */
export function selfIntersects(ring: ReadonlyArray<Vec2>): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // adjacent through the closing edge
      if (segmentsCross(ring[i]!, ring[(i + 1) % n]!, ring[j]!, ring[(j + 1) % n]!)) return true;
    }
  }
  return false;
}

/** Plan-view distance from a point to the outline of a ring. */
export function distanceToRing(p: Vec2, ring: ReadonlyArray<Vec2>): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    best = Math.min(best, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)));
  }
  return best;
}

function pointInRing(p: Vec2, ring: ReadonlyArray<Vec2>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Facet with the largest plan-view overlap with the obstacle footprint (20 × 20 sample grid), or null. */
export function linkObstacle(
  obstacle: ReadonlyArray<Vec2>,
  facets: ReadonlyArray<RoofFacetInput>,
): string | null {
  const xs = obstacle.map((v) => v.x);
  const ys = obstacle.map((v) => v.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const N = 20;
  const counts = new Array<number>(facets.length).fill(0);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const p = { x: x0 + ((i + 0.5) / N) * (x1 - x0), y: y0 + ((j + 0.5) / N) * (y1 - y0) };
      if (!pointInRing(p, obstacle)) continue;
      facets.forEach((f, k) => {
        if (pointInRing(p, f.vertices)) counts[k]!++;
      });
    }
  }
  let best = -1;
  counts.forEach((c, k) => {
    if (c > 0 && (best < 0 || c > counts[best]!)) best = k;
  });
  return best < 0 ? null : facets[best]!.id;
}

const MESSAGES: Record<WarningCode, string> = {
  LOW_QUALITY_SOURCE: 'Andmeallika kvaliteet on madal. Kontrolli mõõtmist.',
  BUILDING_AMBIGUOUS: 'Aadressi lähedal on mitu sarnast hoonet.',
  FLAT_ROOF: 'Tahk on lame (kalle alla 5°). Äravool võib olla sisemine.',
  STEEP_FACET: 'Tahk on järsk (üle 60°).',
  SMALL_FACET: 'Tahk on väike (alla 2 m²) ja võib olla müra.',
  OBSTACLES_UNKNOWN: 'Andmeallikas ei anna takistusi (korstnad, katuseaknad). Need võivad puududa.',
  EAVE_HEIGHT_ESTIMATED: 'Räästa kõrgus on vaikeväärtus, mitte mõõdetud.',
  PARTIAL_COVERAGE: 'Osa hoonest ei ole andmetes kaetud.',
  GEOMETRY_REPAIRED: 'Sisendgeomeetriat parandati (dubleeritud tipud või teravikud).',
};

const warning = (code: WarningCode, facetId: string | null = null): Warning =>
  facetId ? { code, message: MESSAGES[code], facetId } : { code, message: MESSAGES[code] };

/** Local (EPSG:3301) analysis shared by `measureRoof` and `layoutPanels`. */
export type RoofAnalysis = {
  facets: RoofFacetInput[];
  measurements: FacetMeasurement[];
  /** Classified edges; eaves inside the footprint are already turned into walls. */
  edges: RoofEdge[];
  footprint: Vec3[];
  obstacles: (RoofObstacleInput & { facetId: string | null })[];
  repaired: boolean;
  rules: MeasureRules;
};

/** Repairs the input, measures facets, classifies edges and links obstacles (no contract mapping). */
export function analyzeRoof(model: RoofModel, rules: Partial<MeasureRules> = {}): RoofAnalysis {
  const r: MeasureRules = { ...DEFAULT_MEASURE_RULES, ...rules };
  if (model.facets.length === 0) throw new GeometryError('roof model has no facets');

  let repaired = model.repaired ?? false;
  const facets: RoofFacetInput[] = model.facets.map((f) => {
    try {
      const res = repairRing(f.vertices, r.duplicateVertexM);
      repaired ||= res.repaired;
      return { id: f.id, vertices: res.ring, role: f.role };
    } catch (e) {
      throw new GeometryError(`facet ${f.id}: ${(e as Error).message}`);
    }
  });

  const footprint = repairRing(
    model.footprint.map((v) => ({ ...v, z: 0 })),
    r.duplicateVertexM,
  );
  repaired ||= footprint.repaired;

  const measurements = facets.map((f) => measureFacet(f, r.flatPitchDeg));
  // A FLAT facet's outer edge well inside the footprint belongs to a raised flat part or rooftop
  // structure (lift room, stairwell): no gutter, it is a wall junction. Pitched eaves stay eaves even
  // above a lower roof (they normally have a gutter), and so do edges outside the footprint (overhangs).
  const flatFacet = new Set(measurements.filter((m) => m.orientation === 'FLAT').map((m) => m.id));
  const raisedFlatEdge = (e: RoofEdge) => {
    if (!flatFacet.has(e.facetIds[0]!)) return false;
    const mid = { x: (e.start.x + e.end.x) / 2, y: (e.start.y + e.end.y) / 2 };
    return (
      pointInRing(mid, footprint.ring) && distanceToRing(mid, footprint.ring) > r.eaveFootprintToleranceM
    );
  };
  const edges = classifyEdges(facets, r.edges, measurements).map((e) =>
    e.type === 'eave' && raisedFlatEdge(e) ? { ...e, type: 'wall' as const } : e,
  );

  const obstacles = model.obstacles.map((o: RoofObstacleInput) => {
    const ring = repairRing(o.footprint, r.duplicateVertexM);
    repaired ||= ring.repaired;
    return { ...o, footprint: ring.ring, facetId: linkObstacle(ring.ring, facets) };
  });

  return { facets, measurements, edges, footprint: footprint.ring, obstacles, repaired, rules: r };
}

/**
 * Full roof measurement (contract `RoofMeasurement` without `id` / `measuredAt`). Values are not rounded.
 * Throws `GeometryError` when the input cannot be repaired (→ `GEOMETRY_INVALID` in BE-6).
 */
export function measureRoof(model: RoofModel, rules: Partial<MeasureRules> = {}): RoofMeasurementResult {
  const a = analyzeRoof(model, rules);
  const r = a.rules;
  const { facets, measurements: ms, edges } = a;
  const heightsKnown = model.heightsKnown ?? true;
  const drainage = computeDrainage(facets, edges, r.drainage, heightsKnown);
  const heights = buildingHeights(facets, edges);
  const defaultEave = { ...DEFAULT_DRAINAGE_RULES, ...r.drainage }.defaultEaveHeightM;

  const obstacles: Obstacle[] = a.obstacles.map((o) => ({
    id: o.id,
    type: o.type,
    polygon: ringToGeoJson(o.footprint),
    facetId: o.facetId,
    heightM: o.heightM,
  }));

  const warnings: Warning[] = [];
  if (model.source.quality === 'low') warnings.push(warning('LOW_QUALITY_SOURCE'));
  for (const m of ms) {
    if (m.orientation === 'FLAT') warnings.push(warning('FLAT_ROOF', m.id));
    if (m.pitchDeg > r.steepFacetDeg + THRESHOLD_EPS) warnings.push(warning('STEEP_FACET', m.id));
    if (m.areaSlopedM2 < r.smallFacetM2 - THRESHOLD_EPS) warnings.push(warning('SMALL_FACET', m.id));
  }
  if (model.obstaclesKnown === false) warnings.push(warning('OBSTACLES_UNKNOWN'));
  const eaveHeightEstimated = !heightsKnown || heights.eaveHeightM === null;
  if (eaveHeightEstimated) warnings.push(warning('EAVE_HEIGHT_ESTIMATED'));
  if (a.repaired) warnings.push(warning('GEOMETRY_REPAIRED'));
  if (model.partialCoverage) warnings.push(warning('PARTIAL_COVERAGE'));

  return {
    source: {
      provider: model.source.provider,
      quality: model.source.quality,
      capturedAt: model.source.capturedAt,
    },
    building: {
      footprint: ringToGeoJson(a.footprint),
      eaveHeightM: eaveHeightEstimated ? defaultEave : heights.eaveHeightM,
      ridgeHeightM: heightsKnown ? heights.ridgeHeightM : null,
      eaveHeightEstimated,
    },
    // CC-1: vertexHeightsM only when the source gives real heights
    facets: facets.map((f, i) => {
      const c = toContractFacet(f, ms[i]!);
      if (!heightsKnown) delete c.vertexHeightsM;
      return c;
    }),
    edges: edges.map(toContractEdge),
    obstacles,
    totals: computeTotals(ms, edges),
    drainage: toContractDrainage(drainage),
    warnings,
  };
}

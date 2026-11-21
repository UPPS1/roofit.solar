// Fixture engine — measurement. Implements docs/domain/roof-measurements.md §3.1–3.3 and §5 well enough
// to produce consistent fixtures and mock responses. The production implementation is
// packages/roof-geometry (BE-5); BE-5.8 compares its output with these fixtures.
import type {
  DataSource,
  Drainage,
  Edge,
  EdgeType,
  Facet,
  Obstacle,
  ObstacleType,
  Orientation,
  RoofMeasurement,
  Warning,
} from '../generated/aliases';
import {
  dist2,
  dist3,
  lineString,
  pointInPolygon,
  polygon,
  round,
  signedArea,
  type V2,
  type V3,
} from './geo';

export const DRAINAGE_RULES = { maxGutterPerDownpipeM: 10, defaultEaveHeightM: 3 } as const;
const HORIZONTAL_TOLERANCE_M = 0.15;
const FLAT_PITCH_DEG = 5;
const NODE_TOLERANCE_M = 0.2;

export interface ModelFacet {
  id: string;
  /** EPSG:3301 x, y and z = height above ground (m). Any winding; normalised to CCW. */
  vertices: V3[];
}

export interface ModelObstacle {
  id: string;
  type: ObstacleType;
  footprint: V2[];
  heightM: number | null;
  facetId: string | null;
}

export interface RoofModel {
  facets: ModelFacet[];
  obstacles: ModelObstacle[];
  footprint: V2[];
  /** null = unknown → default 3 m and EAVE_HEIGHT_ESTIMATED. */
  eaveHeightM: number | null;
  source: DataSource;
  /** false → OBSTACLES_UNKNOWN warning. */
  obstaclesKnown: boolean;
}

export type MeasurementResult = Omit<RoofMeasurement, 'id' | 'measuredAt'>;

const ORIENTATIONS: Orientation[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function orientationOf(azimuthDeg: number, pitchDeg: number): Orientation {
  if (pitchDeg < FLAT_PITCH_DEG) return 'FLAT';
  return ORIENTATIONS[Math.round(azimuthDeg / 45) % 8]!;
}

interface FacetGeom {
  id: string;
  v: V3[];
  normal: [number, number, number];
  pitchDeg: number;
  azimuthDeg: number;
  orientation: Orientation;
  areaPlanM2: number;
  areaSlopedM2: number;
  zMin: number;
  centroid: V2;
}

function facetGeometry(f: ModelFacet): FacetGeom {
  const plan = f.vertices.map((p) => [p[0], p[1]] as const);
  const v = signedArea(plan) < 0 ? [...f.vertices].reverse() : [...f.vertices];
  const o = v[0]!;
  // Newell normal, relative to the first vertex for numeric stability.
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < v.length; i++) {
    const a = v[i]!;
    const b = v[(i + 1) % v.length]!;
    const [ax, ay, az] = [a[0] - o[0], a[1] - o[1], a[2]];
    const [bx, by, bz] = [b[0] - o[0], b[1] - o[1], b[2]];
    nx += (ay - by) * (az + bz);
    ny += (az - bz) * (ax + bx);
    nz += (ax - bx) * (ay + by);
  }
  const len = Math.hypot(nx, ny, nz);
  [nx, ny, nz] = [nx / len, ny / len, nz / len];
  if (nz < 0) [nx, ny, nz] = [-nx, -ny, -nz];
  const pitchDeg = (Math.acos(Math.min(1, nz)) * 180) / Math.PI;
  let azimuthDeg = ((Math.atan2(nx, ny) * 180) / Math.PI + 360) % 360;
  if (round(azimuthDeg) >= 360) azimuthDeg = 0;
  const areaPlanM2 = Math.abs(signedArea(v.map((p) => [p[0], p[1]] as const)));
  const cx = v.reduce((s, p) => s + p[0], 0) / v.length;
  const cy = v.reduce((s, p) => s + p[1], 0) / v.length;
  return {
    id: f.id,
    v,
    normal: [nx, ny, nz],
    pitchDeg,
    azimuthDeg,
    orientation: orientationOf(azimuthDeg, pitchDeg),
    areaPlanM2,
    areaSlopedM2: areaPlanM2 / Math.cos((pitchDeg * Math.PI) / 180),
    zMin: Math.min(...v.map((p) => p[2])),
    centroid: [cx, cy],
  };
}

const grid = (n: number) => Math.round(n / 0.05);
const key3 = (p: V3) => `${grid(p[0])},${grid(p[1])},${grid(p[2])}`;
const key2 = (p: V2 | V3) => `${grid(p[0])},${grid(p[1])}`;
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

interface Segment {
  facet: FacetGeom;
  a: V3;
  b: V3;
}

/** Facet descends away from the edge → +1, towards it → −1 (§3.2 convexity rule). */
function slopeAwayScore(s: Segment): number {
  const { facet, a, b } = s;
  if (facet.pitchDeg < FLAT_PITCH_DEG) return 0;
  const m: V2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const perp: V2 = [-(b[1] - a[1]), b[0] - a[0]];
  const side = Math.sign(perp[0] * (facet.centroid[0] - m[0]) + perp[1] * (facet.centroid[1] - m[1]));
  const h = Math.hypot(facet.normal[0], facet.normal[1]);
  return (side * (perp[0] * facet.normal[0] + perp[1] * facet.normal[1])) / (h * Math.hypot(...perp));
}

function classifyEdges(facets: FacetGeom[]): { edges: Edge[]; segmentsByEdge: Map<string, Segment> } {
  const groups = new Map<string, Segment[]>();
  const byPlan = new Map<string, Segment[]>();
  for (const facet of facets) {
    for (let i = 0; i < facet.v.length; i++) {
      const seg: Segment = { facet, a: facet.v[i]!, b: facet.v[(i + 1) % facet.v.length]! };
      const k = pairKey(key3(seg.a), key3(seg.b));
      groups.set(k, [...(groups.get(k) ?? []), seg]);
      const kp = pairKey(key2(seg.a), key2(seg.b));
      byPlan.set(kp, [...(byPlan.get(kp) ?? []), seg]);
    }
  }
  const edges: Edge[] = [];
  const segmentsByEdge = new Map<string, Segment>();
  for (const segs of groups.values()) {
    const s = segs[0]!;
    const horizontal = Math.abs(s.a[2] - s.b[2]) < HORIZONTAL_TOLERANCE_M;
    let type: EdgeType;
    if (segs.length >= 2) {
      const convex = segs.reduce((sum, x) => sum + slopeAwayScore(x), 0) > 0;
      type = !convex ? 'valley' : horizontal ? 'ridge' : 'hip';
    } else {
      const meanZ = (s.a[2] + s.b[2]) / 2;
      const higherInPlan = (byPlan.get(pairKey(key2(s.a), key2(s.b))) ?? []).some(
        (o) => o.facet !== s.facet && (o.a[2] + o.b[2]) / 2 > meanZ + 0.3,
      );
      if (higherInPlan) type = 'wall';
      else if (s.facet.pitchDeg < FLAT_PITCH_DEG) type = 'eave';
      else if (!horizontal) type = 'rake';
      else type = meanZ - s.facet.zMin < HORIZONTAL_TOLERANCE_M ? 'eave' : 'wall';
    }
    const id = `E${edges.length + 1}`;
    edges.push({
      id,
      type,
      line: lineString(s.a, s.b),
      lengthM: round(dist3(s.a, s.b)),
      facetIds: [...new Set(segs.map((x) => x.facet.id))].slice(0, 2),
    });
    segmentsByEdge.set(id, s);
  }
  return { edges, segmentsByEdge };
}

function drainage(
  edges: Edge[],
  segmentsByEdge: Map<string, Segment>,
  footprint: readonly V2[],
  eaveHeightM: number,
): Drainage {
  const eaves = edges.filter((e) => e.type === 'eave');
  // Eave endpoints join when they meet in plan AND at the same height (an upper eave above a lower
  // flat roof is a separate gutter run).
  const nodes: V3[] = [];
  const nodeOf = (p: V3): number => {
    const i = nodes.findIndex((n) => dist2(n, p) <= NODE_TOLERANCE_M && Math.abs(n[2] - p[2]) < 0.5);
    if (i >= 0) return i;
    nodes.push(p);
    return nodes.length - 1;
  };
  const ends = eaves.map((e) => {
    const s = segmentsByEdge.get(e.id)!;
    return [nodeOf(s.a), nodeOf(s.b)] as const;
  });
  const adj = new Map<number, number[]>();
  ends.forEach(([a, b], i) => {
    adj.set(a, [...(adj.get(a) ?? []), i]);
    adj.set(b, [...(adj.get(b) ?? []), i]);
  });

  const visited = new Set<number>();
  const runs: Drainage['gutterRuns'] = [];
  let insideCorners = 0;
  let outsideCorners = 0;
  let endCaps = 0;
  for (let start = 0; start < eaves.length; start++) {
    if (visited.has(start)) continue;
    // Collect the component.
    const comp: number[] = [];
    const stack = [start];
    visited.add(start);
    while (stack.length) {
      const e = stack.pop()!;
      comp.push(e);
      for (const n of ends[e]!) {
        for (const o of adj.get(n)!) {
          if (visited.has(o)) continue;
          visited.add(o);
          stack.push(o);
        }
      }
    }
    const compNodes = new Set(comp.flatMap((e) => [...ends[e]!]));
    const degree = (n: number) => adj.get(n)!.filter((e) => comp.includes(e)).length;
    const closedLoop = comp.length >= 3 && [...compNodes].every((n) => degree(n) === 2);
    // Order edges along the chain.
    const startNode = closedLoop
      ? ends[comp[0]!]![0]
      : ([...compNodes].find((n) => degree(n) === 1) ?? ends[comp[0]!]![0]);
    const ordered: number[] = [];
    const used = new Set<number>();
    let node = startNode;
    for (;;) {
      const next = adj.get(node)!.find((e) => comp.includes(e) && !used.has(e));
      if (next === undefined) break;
      used.add(next);
      ordered.push(next);
      const [a, b] = ends[next]!;
      node = a === node ? b : a;
    }
    for (const e of comp) if (!used.has(e)) ordered.push(e);
    // Corners at nodes shared by two edges of this run.
    for (const n of compNodes) {
      const es = adj.get(n)!.filter((e) => comp.includes(e));
      if (es.length !== 2) continue;
      const other = es.map((e) => nodes[ends[e]![0] === n ? ends[e]![1] : ends[e]![0]]!);
      const v = nodes[n]!;
      const u1 = [other[0]![0] - v[0], other[0]![1] - v[1]];
      const u2 = [other[1]![0] - v[0], other[1]![1] - v[1]];
      const l1 = Math.hypot(u1[0]!, u1[1]!);
      const l2 = Math.hypot(u2[0]!, u2[1]!);
      const cos = (u1[0]! * u2[0]! + u1[1]! * u2[1]!) / (l1 * l2);
      const turnDeg = 180 - (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
      if (turnDeg <= 20) continue;
      const m: V2 = [
        v[0] + (0.25 * u1[0]!) / l1 + (0.25 * u2[0]!) / l2,
        v[1] + (0.25 * u1[1]!) / l1 + (0.25 * u2[1]!) / l2,
      ];
      if (pointInPolygon(m, footprint)) outsideCorners++;
      else insideCorners++;
    }
    const lengthM = round(ordered.reduce((s, e) => s + eaves[e]!.lengthM, 0));
    const downpipes = Math.max(1, Math.ceil(lengthM / DRAINAGE_RULES.maxGutterPerDownpipeM - 1e-9));
    if (!closedLoop) endCaps += 2;
    runs.push({
      id: `G${runs.length + 1}`,
      edgeIds: ordered.map((e) => eaves[e]!.id),
      lengthM,
      closedLoop,
      downpipes,
    });
  }
  const downpipes = runs.reduce((s, r) => s + r.downpipes, 0);
  return {
    gutterLengthM: round(eaves.reduce((s, e) => s + e.lengthM, 0)),
    gutterRuns: runs,
    insideCorners,
    outsideCorners,
    endCaps,
    outlets: downpipes,
    downpipes,
    downpipeLengthM: round(downpipes * eaveHeightM),
    rules: { ...DRAINAGE_RULES },
  };
}

export function measureRoof(model: RoofModel): MeasurementResult {
  const geoms = model.facets.map(facetGeometry);
  const { edges, segmentsByEdge } = classifyEdges(geoms);
  const eaveHeightEstimated = model.eaveHeightM === null;
  const eaveHeightM = model.eaveHeightM ?? DRAINAGE_RULES.defaultEaveHeightM;

  const facets: Facet[] = geoms.map((g) => ({
    id: g.id,
    polygon: polygon(g.v),
    pitchDeg: round(g.pitchDeg),
    azimuthDeg: round(g.azimuthDeg),
    orientation: g.orientation,
    areaPlanM2: round(g.areaPlanM2),
    areaSlopedM2: round(g.areaSlopedM2),
    vertexHeightsM: [...g.v, g.v[0]!].map((p) => round(p[2])),
  }));

  const obstacles: Obstacle[] = model.obstacles.map((o) => ({
    id: o.id,
    type: o.type,
    polygon: polygon(o.footprint),
    facetId: o.facetId,
    heightM: o.heightM,
  }));

  const warnings: Warning[] = [];
  if (model.source.quality === 'low')
    warnings.push({ code: 'LOW_QUALITY_SOURCE', message: 'Andmeallika kvaliteet on madal.', facetId: null });
  for (const f of facets) {
    if (f.orientation === 'FLAT')
      warnings.push({
        code: 'FLAT_ROOF',
        message: 'Lame katuseosa, äravool võib olla sisemine.',
        facetId: f.id,
      });
    if (f.pitchDeg > 60)
      warnings.push({ code: 'STEEP_FACET', message: 'Tahk on järsem kui 60°.', facetId: f.id });
    if (f.areaSlopedM2 < 2)
      warnings.push({ code: 'SMALL_FACET', message: 'Tahk on väiksem kui 2 m².', facetId: f.id });
  }
  if (!model.obstaclesKnown)
    warnings.push({
      code: 'OBSTACLES_UNKNOWN',
      message: 'Andmeallikas ei sisalda takistusi.',
      facetId: null,
    });
  if (eaveHeightEstimated)
    warnings.push({
      code: 'EAVE_HEIGHT_ESTIMATED',
      message: 'Räästa kõrgus on vaikeväärtus 3 m.',
      facetId: null,
    });

  const sumBy = (type: EdgeType) =>
    round(edges.filter((e) => e.type === type).reduce((s, e) => s + e.lengthM, 0));
  return {
    source: model.source,
    building: {
      footprint: polygon(signedArea(model.footprint) < 0 ? [...model.footprint].reverse() : model.footprint),
      eaveHeightM: eaveHeightEstimated ? null : round(eaveHeightM),
      ridgeHeightM: round(Math.max(...geoms.flatMap((g) => g.v.map((p) => p[2])))),
      eaveHeightEstimated,
    },
    facets,
    edges,
    obstacles,
    totals: {
      facetCount: facets.length,
      areaPlanM2: round(geoms.reduce((s, g) => s + g.areaPlanM2, 0)),
      areaSlopedM2: round(geoms.reduce((s, g) => s + g.areaSlopedM2, 0)),
      edgeLengthsM: {
        ridge: sumBy('ridge'),
        hip: sumBy('hip'),
        valley: sumBy('valley'),
        eave: sumBy('eave'),
        rake: sumBy('rake'),
        wall: sumBy('wall'),
      },
    },
    drainage: drainage(edges, segmentsByEdge, model.footprint, eaveHeightM),
    warnings,
  };
}

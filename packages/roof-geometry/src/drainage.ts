// Roof totals and the gutter system. Rules: docs/domain/roof-measurements.md §3.3.
import type { Drainage, GutterRun, RoofTotals } from '@roofit/contracts';
import type { RoofEdge } from './edges';
import type { FacetMeasurement } from './facet';
import { openRing } from './geojson';
import type { RoofFacetInput, Vec3 } from './types';

export type DrainageRules = {
  /** Max gutter length served by one downpipe. §3.3: 10 m [default]. */
  maxGutterPerDownpipeM: number;
  /** Eave height used when heights are not known. §3.3: 3.0 m [default]. */
  defaultEaveHeightM: number;
  /** Eave edges whose ends are closer than this (plan view) are joined into one run. §3.3: 0.2 m. */
  joinToleranceM: number;
  /** A turn sharper than this inside a run is a gutter corner. §3.3: 20°. */
  cornerAngleDeg: number;
};

export const DEFAULT_DRAINAGE_RULES: DrainageRules = {
  maxGutterPerDownpipeM: 10,
  defaultEaveHeightM: 3,
  joinToleranceM: 0.2,
  cornerAngleDeg: 20,
};

export type GutterRunResult = {
  id: string;
  edgeIds: string[];
  lengthM: number;
  closedLoop: boolean;
  downpipes: number;
  insideCorners: number;
  outsideCorners: number;
  /** Lowest eave height of the run above ground (the outlets sit at the low point). */
  eaveHeightM: number;
};

export type DrainageResult = {
  gutterLengthM: number;
  gutterRuns: GutterRunResult[];
  insideCorners: number;
  outsideCorners: number;
  endCaps: number;
  outlets: number;
  downpipes: number;
  downpipeLengthM: number;
  /** True when `defaultEaveHeightM` was used instead of measured heights (→ EAVE_HEIGHT_ESTIMATED). */
  eaveHeightEstimated: boolean;
  rules: DrainageRules;
};

/** Run length tolerance for the downpipe count (m). */
export const RUN_LENGTH_TOLERANCE_M = 0.01;

type Oriented = { edge: RoofEdge; a: Vec3; b: Vec3 };

const plan = (p: Vec3, q: Vec3) => Math.hypot(p.x - q.x, p.y - q.y);

/**
 * Builds gutter runs from the eave edges (§3.3). Each eave is oriented so that its facet lies on
 * the left; walking a run in that direction, a left turn is an outside corner and a right turn an
 * inside corner. Pass `heightsKnown = false` when the source has no reliable heights: every run
 * then uses `defaultEaveHeightM` and the result is flagged `eaveHeightEstimated`.
 */
export function computeDrainage(
  facets: ReadonlyArray<RoofFacetInput>,
  edges: ReadonlyArray<RoofEdge>,
  rules: Partial<DrainageRules> = {},
  heightsKnown = true,
): DrainageResult {
  const r: DrainageRules = { ...DEFAULT_DRAINAGE_RULES, ...rules };
  const ccw = new Map(facets.map((f) => [f.id, signedArea2(openRing(f.vertices)) > 0]));

  const eaves: Oriented[] = edges
    .filter((e) => e.type === 'eave')
    .map((e) =>
      ccw.get(e.facetIds[0]!) === false
        ? { edge: e, a: e.end, b: e.start }
        : { edge: e, a: e.start, b: e.end },
    );

  // successor = the unique eave starting where this one ends
  const next = eaves.map((e, i) => {
    const c = eaves.flatMap((o, j) => (j !== i && plan(e.b, o.a) < r.joinToleranceM ? [j] : []));
    return c.length === 1 ? c[0]! : -1;
  });
  const prevCount = eaves.map((_, j) => next.filter((n) => n === j).length);
  // a successor shared by two eaves (branch) breaks both chains
  for (let i = 0; i < next.length; i++) if (next[i]! >= 0 && prevCount[next[i]!]! > 1) next[i] = -1;
  const hasPrev = eaves.map((_, j) => next.includes(j));

  const visited = new Array<boolean>(eaves.length).fill(false);
  const chains: { idx: number[]; closed: boolean }[] = [];
  const walk = (start: number) => {
    const idx: number[] = [];
    let i = start;
    while (i >= 0 && !visited[i]) {
      visited[i] = true;
      idx.push(i);
      i = next[i]!;
    }
    return { idx, closed: i === start };
  };
  eaves.forEach((_, i) => {
    if (!hasPrev[i] && !visited[i]) chains.push(walk(i));
  });
  eaves.forEach((_, i) => {
    if (!visited[i]) chains.push(walk(i)); // remaining eaves are on closed loops
  });

  const runs: GutterRunResult[] = chains.map((c, k) => {
    const parts = c.idx.map((i) => eaves[i]!);
    let inside = 0;
    let outside = 0;
    const joints = c.closed ? parts.length : parts.length - 1;
    for (let j = 0; j < joints; j++) {
      const p = parts[j]!;
      const q = parts[(j + 1) % parts.length]!;
      const turn = turnDeg(p, q);
      if (Math.abs(turn) > r.cornerAngleDeg) {
        if (turn > 0) outside++;
        else inside++;
      }
    }
    const lengthM = parts.reduce((s, p) => s + p.edge.lengthM, 0);
    const lowest = Math.min(...parts.flatMap((p) => [p.a.z, p.b.z]));
    return {
      id: `G${k + 1}`,
      edgeIds: parts.map((p) => p.edge.id),
      lengthM,
      closedLoop: c.closed,
      // 1 cm tolerance: coordinate rounding (e.g. 8-decimal WGS84) must not add a downpipe at exactly 10 m
      downpipes: Math.max(1, Math.ceil((lengthM - RUN_LENGTH_TOLERANCE_M) / r.maxGutterPerDownpipeM)),
      insideCorners: inside,
      outsideCorners: outside,
      eaveHeightM: heightsKnown ? lowest : r.defaultEaveHeightM,
    };
  });

  const downpipes = runs.reduce((s, g) => s + g.downpipes, 0);
  return {
    gutterLengthM: runs.reduce((s, g) => s + g.lengthM, 0),
    gutterRuns: runs,
    insideCorners: runs.reduce((s, g) => s + g.insideCorners, 0),
    outsideCorners: runs.reduce((s, g) => s + g.outsideCorners, 0),
    endCaps: runs.filter((g) => !g.closedLoop).length * 2,
    outlets: downpipes,
    downpipes,
    downpipeLengthM: runs.reduce((s, g) => s + g.downpipes * g.eaveHeightM, 0),
    eaveHeightEstimated: !heightsKnown && runs.length > 0,
    rules: r,
  };
}

/** Signed turn from edge p to edge q in plan view, degrees (positive = left turn). */
function turnDeg(p: Oriented, q: Oriented): number {
  const ux = p.b.x - p.a.x;
  const uy = p.b.y - p.a.y;
  const vx = q.b.x - q.a.x;
  const vy = q.b.y - q.a.y;
  return (Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * 180) / Math.PI;
}

function signedArea2(ring: ReadonlyArray<Vec3>): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return s;
}

/** `RoofTotals` (contract): facet count, areas and edge lengths per type. */
export function computeTotals(
  measurements: ReadonlyArray<FacetMeasurement>,
  edges: ReadonlyArray<RoofEdge>,
): RoofTotals {
  const edgeLengthsM = { ridge: 0, hip: 0, valley: 0, eave: 0, rake: 0, wall: 0 };
  for (const e of edges) edgeLengthsM[e.type] += e.lengthM;
  return {
    facetCount: measurements.length,
    areaPlanM2: measurements.reduce((s, m) => s + m.areaPlanM2, 0),
    areaSlopedM2: measurements.reduce((s, m) => s + m.areaSlopedM2, 0),
    edgeLengthsM,
  };
}

/**
 * Building heights above ground: eave = lowest eave edge, ridge = highest roof vertex.
 * `null` when the roof has no eave edges / no facets.
 */
export function buildingHeights(
  facets: ReadonlyArray<RoofFacetInput>,
  edges: ReadonlyArray<RoofEdge>,
): { eaveHeightM: number | null; ridgeHeightM: number | null } {
  const eaveZ = edges.filter((e) => e.type === 'eave').flatMap((e) => [e.start.z, e.end.z]);
  const allZ = facets.flatMap((f) => f.vertices.map((v) => v.z));
  return {
    eaveHeightM: eaveZ.length ? Math.min(...eaveZ) : null,
    ridgeHeightM: allZ.length ? Math.max(...allZ) : null,
  };
}

/** `Drainage` in the contract shape. Only the contract's `rules` fields are included. */
export function toContractDrainage(d: DrainageResult): Drainage {
  const gutterRuns: GutterRun[] = d.gutterRuns.map((g) => ({
    id: g.id,
    edgeIds: [...g.edgeIds],
    lengthM: g.lengthM,
    closedLoop: g.closedLoop,
    downpipes: g.downpipes,
  }));
  return {
    gutterLengthM: d.gutterLengthM,
    gutterRuns,
    insideCorners: d.insideCorners,
    outsideCorners: d.outsideCorners,
    endCaps: d.endCaps,
    outlets: d.outlets,
    downpipes: d.downpipes,
    downpipeLengthM: d.downpipeLengthM,
    rules: {
      maxGutterPerDownpipeM: d.rules.maxGutterPerDownpipeM,
      defaultEaveHeightM: d.rules.defaultEaveHeightM,
    },
  };
}

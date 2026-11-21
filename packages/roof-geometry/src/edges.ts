// Edge detection and classification. Rules: docs/domain/roof-measurements.md §3.2.
import type { Edge, EdgeType, GeoJsonLineString } from '@roofit/contracts';
import { GeometryError, measureFacet, type FacetMeasurement } from './facet';
import { openRing } from './geojson';
import { toWgs84 } from './projection';
import type { RoofFacetInput, Vec3 } from './types';

export type { EdgeType } from '@roofit/contracts';

export type EdgeRules = {
  /** Vertices closer than this (3D) are the same point. BE-5.3: 0.05 m. */
  vertexToleranceM: number;
  /** Edge is horizontal when its end heights differ by less than this. §3.2: 0.15 m [default]. */
  horizontalToleranceM: number;
  /**
   * …or when its slope is below this angle. Long LOD2 eaves are often 0.2–0.5° off level; 2° stays below
   * the slope of a hip on a 5° roof (3.5°), so hips are never taken for ridges.
   */
  horizontalSlopeDeg: number;
  /** Shared edges whose facets meet at less than this dihedral angle are an internal split, not an edge. */
  coplanarToleranceDeg: number;
};

export const DEFAULT_EDGE_RULES: EdgeRules = {
  vertexToleranceM: 0.05,
  horizontalToleranceM: 0.15,
  horizontalSlopeDeg: 2,
  coplanarToleranceDeg: 1,
};

export type RoofEdge = {
  id: string;
  type: EdgeType;
  start: Vec3;
  end: Vec3;
  /** 3D length in metres. */
  lengthM: number;
  /** One facet (outer edge) or two (shared edge), in input order. */
  facetIds: string[];
};

type Segment = { facetIndex: number; start: Vec3; end: Vec3 };

const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Parameter t ∈ [0, 1] of the closest point on segment ab to p, and the distance to it. */
function project(p: Vec3, a: Vec3, b: Vec3): { t: number; d: number } {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const len2 = abx * abx + aby * aby + abz * abz;
  const t = len2 === 0 ? 0 : ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / len2;
  const c = { x: a.x + t * abx, y: a.y + t * aby, z: a.z + t * abz };
  return { t, d: dist(p, c) };
}

/** Splits every facet ring segment at vertices of other facets that lie on it (T-junctions). */
function segments(facets: ReadonlyArray<ReadonlyArray<Vec3>>, tol: number): Segment[] {
  const all = facets.flatMap((ring) => ring);
  const out: Segment[] = [];
  facets.forEach((ring, facetIndex) => {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      const len = dist(a, b);
      if (len < tol) continue; // duplicate vertex
      const cuts: { t: number; p: Vec3 }[] = [];
      for (const p of all) {
        const { t, d } = project(p, a, b);
        if (d < tol && t * len > tol && (1 - t) * len > tol) cuts.push({ t, p });
      }
      cuts.sort((u, v) => u.t - v.t);
      let prev = a;
      for (const c of cuts) {
        if (dist(prev, c.p) >= tol) {
          out.push({ facetIndex, start: prev, end: c.p });
          prev = c.p;
        }
      }
      out.push({ facetIndex, start: prev, end: b });
    }
  });
  return out;
}

const planeZ = (m: FacetMeasurement, x: number, y: number) => m.plane.a * x + m.plane.b * y + m.plane.c;

/** A point slightly inside the facet next to the segment midpoint (plan view, facet is CCW → interior on the left). */
function interiorPoint(s: Segment, ccw: boolean): { x: number; y: number } {
  const mx = (s.start.x + s.end.x) / 2;
  const my = (s.start.y + s.end.y) / 2;
  const dx = s.end.x - s.start.x;
  const dy = s.end.y - s.start.y;
  const len = Math.hypot(dx, dy) || 1;
  const k = (ccw ? 1 : -1) * Math.min(0.5, len / 4);
  return { x: mx - (dy / len) * k, y: my + (dx / len) * k };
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

function dihedralDeg(a: FacetMeasurement, b: FacetMeasurement): number {
  const na = [-a.plane.a, -a.plane.b, 1];
  const nb = [-b.plane.a, -b.plane.b, 1];
  const dot = na[0]! * nb[0]! + na[1]! * nb[1]! + 1;
  const cos = dot / (Math.hypot(...na) * Math.hypot(...nb));
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
}

/**
 * Finds every roof edge and classifies it (§3.2). Each facet ring segment (split at T-junctions)
 * belongs to exactly one returned edge. Throws `GeometryError` for non-manifold or coplanar joins.
 */
export function classifyEdges(
  facets: ReadonlyArray<RoofFacetInput>,
  rules: Partial<EdgeRules> = {},
  measurements?: ReadonlyArray<FacetMeasurement>,
): RoofEdge[] {
  const r = { ...DEFAULT_EDGE_RULES, ...rules };
  const rings = facets.map((f) => openRing(f.vertices));
  const ms = measurements ?? facets.map((f) => measureFacet(f));
  const ccw = rings.map((ring) => signedArea2(ring) > 0);
  const minZ = rings.map((ring) => Math.min(...ring.map((v) => v.z)));
  const segs = segments(rings, r.vertexToleranceM);

  const used = new Array<boolean>(segs.length).fill(false);
  const edges: RoofEdge[] = [];
  const add = (type: EdgeType, s: Segment, facetIndexes: number[]) =>
    edges.push({
      id: `E${edges.length + 1}`,
      type,
      start: s.start,
      end: s.end,
      lengthM: dist(s.start, s.end),
      facetIds: facetIndexes.map((i) => facets[i]!.id),
    });

  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    const s = segs[i]!;
    used[i] = true;
    const partners: number[] = [];
    for (let j = i + 1; j < segs.length; j++) {
      if (used[j]) continue;
      const o = segs[j]!;
      const same =
        (dist(s.start, o.start) < r.vertexToleranceM && dist(s.end, o.end) < r.vertexToleranceM) ||
        (dist(s.start, o.end) < r.vertexToleranceM && dist(s.end, o.start) < r.vertexToleranceM);
      if (same) partners.push(j);
    }
    const dz = Math.abs(s.start.z - s.end.z);
    const planLen = Math.hypot(s.end.x - s.start.x, s.end.y - s.start.y);
    const horizontal =
      dz < r.horizontalToleranceM ||
      (planLen > 0 && (Math.atan(dz / planLen) * 180) / Math.PI < r.horizontalSlopeDeg);
    const fa = s.facetIndex;
    const ma = ms[fa]!;

    if (partners.length === 0) {
      // outer edge (§3.2 rule 2 and 3)
      let type: EdgeType;
      if (ma.orientation === 'FLAT') type = 'eave';
      else if (!horizontal) type = 'rake';
      else {
        // the edge reaches the facet's lowest level (a slightly tilted LOD2 eave still counts)
        const atLowest = Math.min(s.start.z, s.end.z) - minZ[fa]! < r.horizontalToleranceM;
        type = atLowest ? 'eave' : 'wall';
      }
      add(type, s, [fa]);
      continue;
    }

    if (partners.length > 1) {
      throw new GeometryError(
        `edge of facet ${facets[fa]!.id} is shared by ${partners.length + 1} facets (non-manifold roof)`,
      );
    }
    const j = partners[0]!;
    used[j] = true;
    const fb = segs[j]!.facetIndex;
    if (fb === fa) throw new GeometryError(`facet ${facets[fa]!.id} touches itself along an edge`);
    const mb = ms[fb]!;
    if (dihedralDeg(ma, mb) < r.coplanarToleranceDeg) {
      throw new GeometryError(
        `facets ${facets[fa]!.id} and ${facets[fb]!.id} are coplanar along a shared edge; merge them before measuring`,
      );
    }
    // Convex when facet B's interior lies below facet A's plane (the roof bends down across the edge).
    const pb = interiorPoint(segs[j]!, ccw[fb]!);
    const convex = planeZ(mb, pb.x, pb.y) < planeZ(ma, pb.x, pb.y);
    // §3.2 rule 1; a horizontal concave join (e.g. butterfly roof) is a valley.
    const type: EdgeType = convex ? (horizontal ? 'ridge' : 'hip') : 'valley';
    add(type, s, [fa, fb]);
  }
  return edges;
}

/** Edge in the API contract shape (`Edge`), line in WGS84. */
export function toContractEdge(e: RoofEdge): Edge {
  const line: GeoJsonLineString = { type: 'LineString', coordinates: [toWgs84(e.start), toWgs84(e.end)] };
  return { id: e.id, type: e.type, line, lengthM: e.lengthM, facetIds: [...e.facetIds] };
}

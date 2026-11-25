// Eave overhang under each roof edge (domain rule, roof-measurements.md §3.7, CC-16).
//
// The LOD2 roof outline is the Maa- ja Ruumiamet building outline (ETAK), drawn from aerial photos along
// the roof's outer edge. The walls stand in from it by the overhang. Roof area, edge lengths, drainage and
// the layout are about the roof and do not change; only where the walls are does.
//
// Sources here: the building register (EHR "ehitisalune pind", from the design, at the walls) against
// the outline area, else typical overhangs. Overhangs measured on photos come later with the facade
// (`FacadeAppearance.eaves`) and win over these.
import { FLAT_PITCH_DEG } from './facet';
import type { RoofMeasurementResult } from './measure';
import { toLocal } from './projection';

export const EAVE_OVERHANG = {
  /** Typical overhangs [default]: eave, rake, edge of a flat roof (m). */
  eaveM: 0.5,
  rakeM: 0.3,
  flatM: 0.15,
  /** A rake and a flat roof's edge overhang this share of the eave's (register estimate). */
  rakeShare: 0.6,
  flatShare: 0.3,
  /** The register's footprint as a share of the outline area it may have… */
  minFootprintShare: 0.6,
  maxFootprintShare: 0.995,
  /** …and the eave overhang it may give (m); outside these the register is about something else. */
  minM: 0.15,
  maxM: 1.2,
  /** The register's own outline (ETAK) is used when it is this close to the LOD2 one. */
  outlineTolerance: 0.1,
} as const;

/** Building register areas (EHR): footprint at the walls and the outline it holds (ETAK "ruumikuju"). */
export type BuildingRegisterAreas = {
  footprintM2: number | null;
  outlineM2?: number | null;
};

export type OverhangSource = 'register' | 'default';

export type OverhangEstimate = {
  source: OverhangSource;
  eaveM: number;
  rakeM: number;
  flatM: number;
};

type Kind = 'eave' | 'rake' | 'flat';
type XY = { x: number; y: number };

function ringOf(polygon: { coordinates: number[][][] }): XY[] {
  const ring = (polygon.coordinates[0] ?? []).map((c) => toLocal(c as [number, number]));
  return ring.length > 1 ? ring.slice(0, -1) : ring;
}

function inside(p: XY, ring: readonly XY[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/**
 * Each eave and rake edge with its kind and plan length, and `covered` when a lower roof lies under it:
 * the roof still overhangs the wall there (Loode tn 3: the main roof's east verge over the garage), but
 * there is no ground under it, so the register's footprint does not see that overhang.
 */
function outlineEdges(m: RoofMeasurementResult) {
  const rings = new Map(m.facets.map((f) => [f.id, ringOf(f.polygon)]));
  const pitch = new Map(m.facets.map((f) => [f.id, f.pitchDeg]));
  return m.edges.flatMap((e) => {
    if (e.type !== 'eave' && e.type !== 'rake') return [];
    // a cover's edges (C1, … from the roof completion) are not on the building outline
    if (e.facetIds.every((id) => /^C\d+$/.test(id))) return [];
    const own = e.facetIds[0]!;
    const pts = e.line.coordinates.map((c) => toLocal(c as [number, number]));
    const a = pts[0]!;
    const b = pts[pts.length - 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const deg = pitch.get(own) ?? 0;
    const kind: Kind = e.type === 'rake' ? 'rake' : deg < FLAT_PITCH_DEG ? 'flat' : 'eave';
    let covered = false;
    if (len > 0.05) {
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
      const ownRing = rings.get(own) ?? [];
      const step = (s: number) => ({ x: mid.x + n.x * s, y: mid.y + n.y * s });
      const out = inside(step(0.3), ownRing) ? step(-0.3) : step(0.3);
      covered = m.facets.some((f) => f.id !== own && inside(out, rings.get(f.id) ?? []));
    }
    return [{ id: e.id, kind, planM: len, covered }];
  });
}

const round = (v: number) => Math.round(v * 100) / 100;

/**
 * The overhangs for this roof: from the building register when it fits (§3.7), else typical ones.
 * `outlineAreaM2` is the LOD2 roof outline's plan area (the building footprint of the model).
 */
export function estimateOverhang(
  m: RoofMeasurementResult,
  outlineAreaM2: number,
  register?: BuildingRegisterAreas | null,
): OverhangEstimate {
  const fallback: OverhangEstimate = {
    source: 'default',
    eaveM: EAVE_OVERHANG.eaveM,
    rakeM: EAVE_OVERHANG.rakeM,
    flatM: EAVE_OVERHANG.flatM,
  };
  const footprint = register?.footprintM2 ?? null;
  if (footprint === null || !(footprint > 0) || !(outlineAreaM2 > 0)) return fallback;
  const theirs = register?.outlineM2 ?? null;
  const outline =
    theirs !== null &&
    theirs > 0 &&
    Math.abs(theirs - outlineAreaM2) <= outlineAreaM2 * EAVE_OVERHANG.outlineTolerance
      ? theirs
      : outlineAreaM2;
  const share = footprint / outline;
  if (share < EAVE_OVERHANG.minFootprintShare || share > EAVE_OVERHANG.maxFootprintShare) return fallback;
  const weight: Record<Kind, number> = {
    eave: 1,
    rake: EAVE_OVERHANG.rakeShare,
    flat: EAVE_OVERHANG.flatShare,
  };
  const weighted = outlineEdges(m)
    .filter((e) => !e.covered)
    .reduce((s, e) => s + weight[e.kind] * e.planM, 0);
  if (weighted < 1) return fallback;
  const eaveM = (outline - footprint) / weighted;
  if (eaveM < EAVE_OVERHANG.minM || eaveM > EAVE_OVERHANG.maxM) return fallback;
  return {
    source: 'register',
    eaveM: round(eaveM),
    rakeM: round(eaveM * EAVE_OVERHANG.rakeShare),
    flatM: round(eaveM * EAVE_OVERHANG.flatShare),
  };
}

/** The measurement with `overhangM` on its eave and rake edges and `building.overhangSource` (CC-16). */
export function withOverhangs<T extends RoofMeasurementResult>(m: T, estimate: OverhangEstimate): T {
  const byId = new Map(outlineEdges(m).map((e) => [e.id, e]));
  return {
    ...m,
    building: { ...m.building, overhangSource: estimate.source },
    edges: m.edges.map((e) => {
      const o = byId.get(e.id);
      if (!o) return e;
      const overhangM =
        o.kind === 'rake' ? estimate.rakeM : o.kind === 'flat' ? estimate.flatM : estimate.eaveM;
      return { ...e, overhangM };
    }),
  };
}

// Eave overhang under each roof edge for the 3D views (roof-measurements.md §3.7, CC-16).
//
// The LOD2 roof outline is the roof's outer edge; the walls stand in from it by the overhang. Per edge,
// the first of: measured on the photos (`FacadeAppearance.eaves`), the photos' overall estimate
// (`eaveOverhangM`), the measurement (`Edge.overhangM`: building register or typical), typical.
import type { Edge, Facet } from '@roofit/contracts';
import type { FacadeAppearance } from '@/features/customer/facade';
import { vertexKey } from './plan-geometry';

/** Typical overhangs (m), as in the domain document; for measurements made before CC-16. */
export const TYPICAL_OVERHANG = { eave: 0.5, rake: 0.3, flat: 0.15 } as const;
/** A rake overhangs this share of the eave (domain document §3.7). */
const RAKE_SHARE = 0.6;
const FLAT_PITCH_DEG = 5;
const MAX_OVERHANG_M = 1.5;

export const edgeKeyOf = (a: readonly number[], b: readonly number[]) =>
  [vertexKey(a), vertexKey(b)].sort().join('|');

/** Overhang (m) by edge key (sorted vertex keys, `|` between) for every eave and rake edge. */
export function overhangsByEdge(
  edges: readonly Edge[],
  facets: readonly Pick<Facet, 'id' | 'pitchDeg'>[],
  appearance?: Pick<FacadeAppearance, 'eaves' | 'eaveOverhangM'> | null,
): Record<string, number> {
  const pitch = new Map(facets.map((f) => [f.id, f.pitchDeg]));
  const measured = new Map((appearance?.eaves ?? []).map((e) => [e.edgeKey, e.overhangM]));
  const guess = appearance?.eaveOverhangM ?? 0;
  const out: Record<string, number> = {};
  for (const edge of edges) {
    if (edge.type !== 'eave' && edge.type !== 'rake') continue;
    const coords = edge.line.coordinates;
    const a = coords[0];
    const b = coords[coords.length - 1];
    if (!a || !b) continue;
    const key = edgeKeyOf(a, b);
    const flat = (pitch.get(edge.facetIds[0] ?? '') ?? 90) < FLAT_PITCH_DEG;
    const kind = edge.type === 'rake' ? 'rake' : flat ? 'flat' : 'eave';
    let value = measured.get(key);
    // a covered eave (a lower roof under it, overhang 0) keeps 0 whatever the photos guess
    if (value === undefined && guess > 0 && kind !== 'flat' && edge.overhangM !== 0) {
      value = kind === 'rake' ? guess * RAKE_SHARE : guess;
    }
    value ??= edge.overhangM ?? TYPICAL_OVERHANG[kind];
    out[key] = Math.min(MAX_OVERHANG_M, Math.max(0, value));
  }
  return out;
}

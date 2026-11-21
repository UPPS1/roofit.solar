// Stand-in for the BE-5.9 correction `fillNotches` (ADR 0003), so the CC-4 mock fixture
// `pilliroo-11-corrected` is exact before roof-geometry has `applyCorrections`.
// A reflex (inward) plan corner B between A and C becomes D = A + C − B with its height on the facet plane,
// then vertices within 1 cm of the straight line between their neighbours are dropped. Source points that
// are only nearly collinear (coordinates rounded to 1 cm) stay, so the area stays exact to the source.
// TODO(BE-5.9): build pilliroo-11-corrected with `applyCorrections` from @roofit/roof-geometry.
import { ensureCounterClockwise, fitPlane, type RoofModel, type Vec3 } from '@roofit/roof-geometry';

/** Plan turn at b (> 0 = left turn = convex corner of a counter-clockwise ring). */
const turn = (a: Vec3, b: Vec3, c: Vec3) => (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);

function dropCollinear(ring: Vec3[], tol = 0.01): Vec3[] {
  let out = ring;
  for (let changed = true; changed && out.length > 3; ) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i - 1 + out.length) % out.length]!;
      const p = out[i]!;
      const b = out[(i + 1) % out.length]!;
      const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
      const len2 = d.x * d.x + d.y * d.y + d.z * d.z;
      if (len2 === 0) continue;
      const t = ((p.x - a.x) * d.x + (p.y - a.y) * d.y + (p.z - a.z) * d.z) / len2;
      const off = Math.hypot(a.x + t * d.x - p.x, a.y + t * d.y - p.y, a.z + t * d.z - p.z);
      if (t > 0 && t < 1 && off < tol) {
        out = out.filter((_, k) => k !== i);
        changed = true;
        break;
      }
    }
  }
  return out;
}

/** Fills the rectangular notches of one facet (its reflex corners). Other facets are unchanged. */
export function fillNotches(model: RoofModel, facetId: string): RoofModel {
  const facet = model.facets.find((f) => f.id === facetId);
  if (!facet) throw new Error(`fillNotches: no facet ${facetId}`);
  const plane = fitPlane(facet.vertices);
  const ring = ensureCounterClockwise(facet.vertices);
  const n = ring.length;
  const filled = ring.map((b, i) => {
    const a = ring[(i - 1 + n) % n]!;
    const c = ring[(i + 1) % n]!;
    if (turn(a, b, c) >= 0) return b;
    const x = a.x + c.x - b.x;
    const y = a.y + c.y - b.y;
    return { x, y, z: plane.a * x + plane.b * y + plane.c };
  });
  if (filled.every((v, i) => v === ring[i])) throw new Error(`fillNotches: facet ${facetId} has no notch`);
  return {
    ...model,
    facets: model.facets.map((f) => (f.id === facetId ? { id: f.id, vertices: dropCollinear(filled) } : f)),
  };
}

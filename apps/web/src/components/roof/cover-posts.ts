// Covers (katusealused): roof pieces the roof completion added outside the building outline from the
// laser scan, e.g. a carport or a boat shelter (ids C1, C2, … — the contract has no role field; the
// layout uses the same rule). The building outline holds every walled part, so a cover stands on posts.
export type XY = readonly [number, number];

export const isCoverFacet = (id: string) => /^C\d+$/.test(id);

/** Posts no further apart than this (m). */
export const POST_SPACING_M = 3;
/** Posts no closer than this to each other (m). */
export const POST_MIN_GAP_M = 1.5;
/** A cover edge this close to the house leans on its wall: no posts there (m). */
export const NEAR_HOUSE_M = 0.8;

function distanceToSegment(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/**
 * Post positions along a cover's free edges (plan metres): every corner and enough in between, none
 * where the edge runs along the house (`house`: the house's outline segments).
 */
export function coverPosts(ring: readonly XY[], house: readonly (readonly [XY, XY])[]): XY[] {
  const nearHouse = (p: XY) => house.some(([a, b]) => distanceToSegment(p, a, b) <= NEAR_HOUSE_M);
  const posts: XY[] = [];
  const add = (p: XY) => {
    if (nearHouse(p)) return;
    if (posts.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < POST_MIN_GAP_M)) return;
    posts.push(p);
  };
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const mid: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (nearHouse(mid)) continue;
    const n = Math.max(1, Math.ceil(len / POST_SPACING_M));
    for (let k = 0; k <= n; k++) add([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return posts;
}

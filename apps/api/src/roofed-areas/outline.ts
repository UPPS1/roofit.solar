// Plan outline of one katusealune solid. The CityGML is a set of triangles, not one footprint.
// The roof faces (everything that is not the floor) share interior edges; the boundary is the contour.

export type Xy = { x: number; y: number };

function key(p: Xy): string {
  return `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
}

function planArea(ring: readonly Xy[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

function convexHull(points: readonly Xy[]): Xy[] {
  const uniq = new Map<string, Xy>();
  for (const p of points) uniq.set(key(p), p);
  const pts = [...uniq.values()].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length < 3) return pts;
  const cross = (o: Xy, a: Xy, b: Xy) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Xy[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0)
      lower.pop();
    lower.push(p);
  }
  const upper: Xy[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0)
      upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

function stitch(edges: { a: Xy; b: Xy }[]): Xy[] | null {
  const from = new Map<string, { a: Xy; b: Xy }[]>();
  for (const e of edges) {
    const list = from.get(key(e.a)) ?? [];
    list.push(e);
    from.set(key(e.a), list);
  }
  const used = new Set<{ a: Xy; b: Xy }>();
  const start = edges[0]!;
  used.add(start);
  const ring: Xy[] = [start.a];
  let current = start;
  for (let n = 0; n < edges.length; n++) {
    if (ring.length >= 3 && key(current.b) === key(ring[0]!)) return ring;
    const next = (from.get(key(current.b)) ?? []).find((e) => !used.has(e));
    if (!next) return null;
    used.add(next);
    ring.push(current.b);
    current = next;
  }
  return null;
}

/**
 * Contour of the roof faces. `rings` are open plan rings; `meanZ` selects the floor (the lowest
 * faces are dropped). Falls back to the convex hull when the boundary does not stitch.
 */
export function roofOutline(faces: readonly { ring: readonly Xy[]; meanZ: number }[]): Xy[] | null {
  const flat = faces.filter((f) => planArea(f.ring) > 0.5);
  if (flat.length === 0) return null;
  const floorZ = Math.min(...flat.map((f) => f.meanZ));
  const roof = flat.filter((f) => f.meanZ > floorZ + 0.4);
  const use = roof.length > 0 ? roof : flat;
  const counts = new Map<string, { a: Xy; b: Xy; n: number }>();
  for (const face of use) {
    for (let i = 0; i < face.ring.length; i++) {
      const a = face.ring[i]!;
      const b = face.ring[(i + 1) % face.ring.length]!;
      if (key(a) === key(b)) continue;
      const ka = key(a);
      const kb = key(b);
      const id = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const prev = counts.get(id);
      if (prev) prev.n += 1;
      else counts.set(id, { a, b, n: 1 });
    }
  }
  const boundary = [...counts.values()].filter((e) => e.n === 1);
  const stitched = boundary.length >= 3 ? stitch(boundary) : null;
  if (stitched && planArea(stitched) > 1) return stitched;
  const hull = convexHull(use.flatMap((f) => [...f.ring]));
  return hull.length >= 3 ? hull : null;
}

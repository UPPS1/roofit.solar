// LOD2 is the roof seen from above, so the roof outline stays put.
// An eave is drawn by pulling the walls inward. Plan metres: x east, y north, z up.
// A corner on both an eave and a rake takes both inward shifts, so the walls still meet.

export const ROOF_THICKNESS_M = 0.1;

export type PlanPoint = { x: number; y: number; z: number };

export type ShellVertex = PlanPoint & { key: string };

export type ShellFacetIn = {
  id: string;
  /** Outer ring without the repeated closing point. */
  ring: ShellVertex[];
};

export type ShellEdgeIn = {
  type: string;
  a: string;
  b: string;
};

export type ShellFacet = {
  id: string;
  top: PlanPoint[];
  bottom: PlanPoint[];
};

export type ShellGable = {
  feet: [ShellVertex, ShellVertex];
  apex: ShellVertex;
  /** The feet on the LOD2 outline, before the walls moved in (facade fractions are of this edge). */
  outlineFeet: [ShellVertex, ShellVertex];
};

export type RoofShell = {
  /** Roof surface on the LOD2 outline, with a thin slab. */
  facets: ShellFacet[];
  /** Wall position under the roof. Missing keys stay on the roof line. */
  walls: Map<string, ShellVertex>;
  gables: ShellGable[];
};

type Plane = { nx: number; ny: number; nz: number; x: number; y: number; z: number };

function planeOf(ring: readonly PlanPoint[]): Plane | null {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    nx += (a.y - b.y) * (a.z + b.z);
    ny += (a.z - b.z) * (a.x + b.x);
    nz += (a.x - b.x) * (a.y + b.y);
  }
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-8) return null;
  if (nz < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  const p = ring[0]!;
  return { nx: nx / len, ny: ny / len, nz: nz / len, x: p.x, y: p.y, z: p.z };
}

function zOnPlane(plane: Plane, x: number, y: number): number {
  if (Math.abs(plane.nz) < 1e-6) return plane.z;
  return plane.z - (plane.nx * (x - plane.x) + plane.ny * (y - plane.y)) / plane.nz;
}

function centroid(ring: readonly PlanPoint[]): PlanPoint {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of ring) {
    x += p.x;
    y += p.y;
    z += p.z;
  }
  const n = Math.max(1, ring.length);
  return { x: x / n, y: y / n, z: z / n };
}

/** Unit plan vector pointing away from the facet. */
function outward(a: PlanPoint, b: PlanPoint, center: PlanPoint): { x: number; y: number } | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const left = { x: -dy / len, y: dx / len };
  const toCenterX = center.x - (a.x + b.x) / 2;
  const toCenterY = center.y - (a.y + b.y) / 2;
  return left.x * toCenterX + left.y * toCenterY < 0 ? left : { x: -left.x, y: -left.y };
}

/** Each vector is already an outward normal times that edge's overhang. */
function shiftOf(scaled: { x: number; y: number }[]): { x: number; y: number } {
  if (scaled.length === 0) return { x: 0, y: 0 };
  if (scaled.length === 1) return { x: scaled[0]!.x, y: scaled[0]!.y };
  let x = 0;
  let y = 0;
  for (const n of scaled) {
    x += n.x;
    y += n.y;
  }
  const a = scaled[0]!;
  const b = scaled[1]!;
  const la = Math.hypot(a.x, a.y) || 1;
  const lb = Math.hypot(b.x, b.y) || 1;
  const dot = (a.x / la) * (b.x / lb) + (a.y / la) * (b.y / lb);
  const scale = 1 / Math.max(0.25, 1 + dot);
  return { x: x * scale, y: y * scale };
}

/**
 * Where an opening's ends go: facade fractions are of the LOD2 wall (`start` → `end`, the roof outline,
 * CC-12); the wall stands in from it by the overhang (CC-16). Each outline end is moved straight onto the
 * wall's line, so windows keep their place and size in metres.
 */
export function ontoWallLine(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
): { x: number; y: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-9) return { x: p.x, y: p.y };
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  return { x: a.x + dx * t, y: a.y + dy * t };
}

export function buildRoofShell(
  facets: ShellFacetIn[],
  edges: ShellEdgeIn[],
  overhangM: number,
  overhangByEdge: Readonly<Record<string, number>> = {},
): RoofShell {
  const byKey = new Map<string, ShellVertex>();
  const facetOf = new Map<string, ShellFacetIn>();
  for (const facet of facets) {
    for (let i = 0; i < facet.ring.length; i++) {
      const v = facet.ring[i]!;
      byKey.set(v.key, v);
      const next = facet.ring[(i + 1) % facet.ring.length]!;
      const key = [v.key, next.key].sort().join('|');
      if (!facetOf.has(key)) facetOf.set(key, facet);
    }
  }

  const onEave = new Set<string>();
  for (const edge of edges) {
    if (edge.type === 'eave') {
      onEave.add(edge.a);
      onEave.add(edge.b);
    }
  }

  const edgeOverhang = (a: string, b: string) => {
    const specific = overhangByEdge[[a, b].sort().join('|')];
    return typeof specific === 'number' && Number.isFinite(specific) ? Math.max(0, specific) : overhangM;
  };
  const normals = new Map<string, { x: number; y: number }[]>();
  const addNormal = (key: string, n: { x: number; y: number }) => {
    const list = normals.get(key);
    if (list) list.push(n);
    else normals.set(key, [n]);
  };
  for (const edge of edges) {
    if (edge.type !== 'eave' && edge.type !== 'rake') continue;
    const a = byKey.get(edge.a);
    const b = byKey.get(edge.b);
    const facet = facetOf.get([edge.a, edge.b].sort().join('|'));
    if (!a || !b || !facet) continue;
    const n = outward(a, b, centroid(facet.ring));
    if (!n) continue;
    const reach = edgeOverhang(edge.a, edge.b);
    for (const key of [edge.a, edge.b]) {
      if (onEave.has(key)) addNormal(key, { x: n.x * reach, y: n.y * reach });
    }
  }

  let cx = 0;
  let cy = 0;
  for (const vertex of byKey.values()) {
    cx += vertex.x;
    cy += vertex.y;
  }
  const center = { x: cx / Math.max(1, byKey.size), y: cy / Math.max(1, byKey.size), z: 0 };
  const cap = (vertex: PlanPoint, shift: { x: number; y: number }) => {
    const len = Math.hypot(shift.x, shift.y);
    const room = Math.hypot(center.x - vertex.x, center.y - vertex.y) * 0.8;
    if (len <= room || len < 1e-6) return shift;
    const scale = room / len;
    return { x: shift.x * scale, y: shift.y * scale };
  };

  const planes = new Map(facets.map((facet) => [facet.id, planeOf(facet.ring)]));
  const owner = new Map<string, string>();
  for (const facet of facets) {
    for (const vertex of facet.ring) if (!owner.has(vertex.key)) owner.set(vertex.key, facet.id);
  }

  const walls = new Map<string, ShellVertex>();
  for (const [key, vertex] of byKey) {
    const outwardShift = shiftOf(normals.get(key) ?? []);
    const shift = cap(vertex, { x: -outwardShift.x, y: -outwardShift.y });
    if (Math.hypot(shift.x, shift.y) < 1e-6) continue;
    const plane = planes.get(owner.get(key) ?? '');
    const x = vertex.x + shift.x;
    const y = vertex.y + shift.y;
    const roofZ = plane ? zOnPlane(plane, x, y) : vertex.z;
    walls.set(key, { key, x, y, z: plane ? roofZ - plane.nz * ROOF_THICKNESS_M : roofZ });
  }

  const built: ShellFacet[] = facets.map((facet) => {
    const plane = planes.get(facet.id) ?? null;
    const top = facet.ring.map((v) => ({ x: v.x, y: v.y, z: v.z }));
    const bottom = plane
      ? top.map((p) => ({
          x: p.x - plane.nx * ROOF_THICKNESS_M,
          y: p.y - plane.ny * ROOF_THICKNESS_M,
          z: p.z - plane.nz * ROOF_THICKNESS_M,
        }))
      : top.map((p) => ({ ...p, z: p.z - ROOF_THICKNESS_M }));
    return { id: facet.id, top, bottom };
  });

  const rakesAt = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.type !== 'rake') continue;
    for (const [key, other] of [
      [edge.a, edge.b],
      [edge.b, edge.a],
    ] as const) {
      const list = rakesAt.get(key);
      if (list) list.push(other);
      else rakesAt.set(key, [other]);
    }
  }

  const gables: ShellGable[] = [];
  for (const [apexKey, feetKeys] of rakesAt) {
    if (feetKeys.length !== 2) continue;
    const apex = byKey.get(apexKey);
    const footA = byKey.get(feetKeys[0]!);
    const footB = byKey.get(feetKeys[1]!);
    if (!apex || !footA || !footB) continue;
    if (apex.z < footA.z + 0.4 || apex.z < footB.z + 0.4) continue;
    const place = (v: ShellVertex): ShellVertex => walls.get(v.key) ?? v;
    const rakeNormal = (foot: ShellVertex) => {
      const facet = facetOf.get([apex.key, foot.key].sort().join('|'));
      return facet ? outward(apex, foot, centroid(facet.ring)) : null;
    };
    const out = [footA, footB].flatMap((foot) => {
      const n = rakeNormal(foot);
      if (!n) return [];
      const reach = edgeOverhang(apex.key, foot.key);
      return [{ x: n.x * reach, y: n.y * reach }];
    });
    const inward = shiftOf(out);
    const movedApex = cap(apex, { x: -inward.x, y: -inward.y });
    const apexPlane = planes.get(owner.get(apex.key) ?? '');
    gables.push({
      feet: [place(footA), place(footB)],
      outlineFeet: [footA, footB],
      apex: {
        ...apex,
        x: apex.x + movedApex.x,
        y: apex.y + movedApex.y,
        z: apex.z - (apexPlane?.nz ?? 1) * ROOF_THICKNESS_M,
      },
    });
  }

  return { facets: built, walls, gables };
}

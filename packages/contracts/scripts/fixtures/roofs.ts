// Roof models for fixtures: the five synthetic test roofs (docs/domain/roof-measurements.md §6)
// and one real house (Pilliroo tn 11, EHR LOD2 from the Maa- ja Ruumiamet 3D twin API).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RoofModel, V2, V3 } from '../../src/fixture-engine';
import { signedArea } from '../../src/fixture-engine';

export interface RoofFixture {
  id: string;
  label: string;
  model: RoofModel;
}

const SYNTHETIC_SOURCE = { provider: 'fixture', quality: 'high', capturedAt: null } as const;
const tan = (deg: number) => Math.tan((deg * Math.PI) / 180);

// Synthetic roofs sit in Tartu (EPSG:3301), 80 m apart.
const BASE_X = 659000;
const BASE_Y = 6471000;
const at = (k: number) => {
  const ox = BASE_X + k * 80;
  const oy = BASE_Y;
  const p3 = (x: number, y: number, z: number): V3 => [ox + x, oy + y, z];
  const p2 = (x: number, y: number): V2 => [ox + x, oy + y];
  return { p3, p2 };
};

function gable(k: number, id: string, label: string, withChimney: boolean): RoofFixture {
  const { p3, p2 } = at(k);
  const eave = 3;
  const ridge = eave + 4 * tan(30);
  return {
    id,
    label,
    model: {
      facets: [
        { id: 'F1', vertices: [p3(0, 0, eave), p3(10, 0, eave), p3(10, 4, ridge), p3(0, 4, ridge)] }, // south
        { id: 'F2', vertices: [p3(0, 4, ridge), p3(10, 4, ridge), p3(10, 8, eave), p3(0, 8, eave)] }, // north
      ],
      obstacles: withChimney
        ? [
            {
              id: 'O1',
              type: 'chimney',
              footprint: [p2(2.7, 1.7), p2(3.3, 1.7), p2(3.3, 2.3), p2(2.7, 2.3)],
              heightM: 1,
              facetId: 'F1',
            },
          ]
        : [],
      footprint: [p2(0, 0), p2(10, 0), p2(10, 8), p2(0, 8)],
      eaveHeightM: eave,
      source: SYNTHETIC_SOURCE,
      obstaclesKnown: true,
    },
  };
}

function hip(k: number): RoofFixture {
  const { p3, p2 } = at(k);
  const e = 3;
  const r = e + 4 * tan(25);
  return {
    id: 'hip-12x8-25',
    label: 'Kelpkatus 12 × 8 m, 25°',
    model: {
      facets: [
        { id: 'F1', vertices: [p3(0, 0, e), p3(12, 0, e), p3(8, 4, r), p3(4, 4, r)] }, // south
        { id: 'F2', vertices: [p3(12, 0, e), p3(12, 8, e), p3(8, 4, r)] }, // east
        { id: 'F3', vertices: [p3(12, 8, e), p3(0, 8, e), p3(4, 4, r), p3(8, 4, r)] }, // north
        { id: 'F4', vertices: [p3(0, 8, e), p3(0, 0, e), p3(4, 4, r)] }, // west
      ],
      obstacles: [],
      footprint: [p2(0, 0), p2(12, 0), p2(12, 8), p2(0, 8)],
      eaveHeightM: e,
      source: SYNTHETIC_SOURCE,
      obstaclesKnown: true,
    },
  };
}

/** Main wing 10 × 8 m (ridge along x) + wing 8 m wide, 6 m long to the south (ridge along y), 35°. */
function lShape(k: number): RoofFixture {
  const { p3, p2 } = at(k);
  const e = 3;
  const r = e + 4 * tan(35);
  return {
    id: 'l-shape-valley',
    label: 'L-kujuline viilkatus, tiivad 10 × 8 ja 6 × 8 m, 35°',
    model: {
      facets: [
        // Main north. The ridge is split at x = 6 where the wing ridge meets it, so it shares edges with F2 and F3.
        { id: 'F1', vertices: [p3(0, 4, r), p3(6, 4, r), p3(10, 4, r), p3(10, 8, e), p3(0, 8, e)] },
        { id: 'F2', vertices: [p3(0, 0, e), p3(2, 0, e), p3(6, 4, r), p3(0, 4, r)] }, // main south (west part)
        { id: 'F3', vertices: [p3(10, 0, e), p3(10, 4, r), p3(6, 4, r)] }, // main south (east part)
        { id: 'F4', vertices: [p3(2, -6, e), p3(6, -6, r), p3(6, 4, r), p3(2, 0, e)] }, // wing west
        { id: 'F5', vertices: [p3(6, -6, r), p3(10, -6, e), p3(10, 0, e), p3(6, 4, r)] }, // wing east
      ],
      obstacles: [],
      footprint: [p2(0, 0), p2(2, 0), p2(2, -6), p2(10, -6), p2(10, 8), p2(0, 8)],
      eaveHeightM: e,
      source: SYNTHETIC_SOURCE,
      obstaclesKnown: true,
    },
  };
}

function flat(k: number): RoofFixture {
  const { p3, p2 } = at(k);
  const e = 3;
  const top = e + 10 * tan(2);
  return {
    id: 'flat-15x10',
    label: 'Lamekatus 15 × 10 m, 2°',
    model: {
      facets: [{ id: 'F1', vertices: [p3(0, 0, e), p3(15, 0, e), p3(15, 10, top), p3(0, 10, top)] }],
      obstacles: [],
      footprint: [p2(0, 0), p2(15, 0), p2(15, 10), p2(0, 10)],
      eaveHeightM: e,
      source: SYNTHETIC_SOURCE,
      obstaclesKnown: true,
    },
  };
}

// ---------- Pilliroo tn 11 (real data) ----------

interface Lod2Particle {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  nx: number;
  ny: number;
  nz: number;
}

/** EHR building footprint (EHR code 121388566), EPSG:3301. */
export const PILLIROO_FOOTPRINT: V2[] = [
  [533483.86, 6469588.77],
  [533488.89, 6469584.5],
  [533490.48, 6469586.38],
  [533492.54, 6469584.63],
  [533494.87, 6469587.39],
  [533498.67, 6469584.16],
  [533486.16, 6469569.41],
  [533477.97, 6469576.35],
  [533478.11, 6469576.51],
  [533475.57, 6469578.67],
  [533480.28, 6469584.22],
  [533480.12, 6469584.36],
];
/** Neighbour (Pilliroo tn 9, EHR 121413139) — second building candidate on the map. */
export const PILLIROO9_FOOTPRINT: V2[] = [
  [533449.45, 6469618.61],
  [533442.85, 6469610.8],
  [533446.37, 6469607.83],
  [533443.59, 6469604.54],
  [533450.58, 6469598.64],
  [533453.19, 6469601.73],
  [533459.83, 6469596.11],
  [533466.6, 6469604.11],
];

/** Merge LOD2 roof triangles into facets: group by plane, split by connectivity, trace the outline. */
function pillirooFacets(particles: Lod2Particle[]): {
  facets: { id: string; vertices: V3[] }[];
  ground: number;
} {
  const ground = Math.min(...particles.flatMap((p) => [p.z0, p.z1, p.z2]));
  const roof = particles.filter((p) => p.nz > 0.1);
  const vk = (x: number, y: number, z: number) =>
    `${Math.round(x * 20)},${Math.round(y * 20)},${Math.round(z * 20)}`;
  const groups = new Map<string, Lod2Particle[]>();
  // Group by roof plane: pitch (2°) + azimuth (10°) buckets; near-flat triangles by height (0.5 m).
  // LOD2 normals differ slightly between triangles of the same plane, so exact normals would split facets.
  for (const p of roof) {
    const pitch = (Math.acos(Math.min(1, p.nz)) * 180) / Math.PI;
    const az = ((Math.atan2(p.nx, p.ny) * 180) / Math.PI + 360) % 360;
    const k =
      pitch < 5
        ? `flat|${Math.round((p.z0 + p.z1 + p.z2) / 3 / 0.5)}`
        : `${Math.round(pitch / 2)}|${Math.round(az / 10) % 36}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const facets: { id: string; vertices: V3[] }[] = [];
  for (const tris of groups.values()) {
    // Connected components by shared vertices.
    const comps: Lod2Particle[][] = [];
    for (const t of tris) {
      const keys = [vk(t.x0, t.y0, t.z0), vk(t.x1, t.y1, t.z1), vk(t.x2, t.y2, t.z2)];
      const hits = comps.filter((c) =>
        c.some((o) =>
          [vk(o.x0, o.y0, o.z0), vk(o.x1, o.y1, o.z1), vk(o.x2, o.y2, o.z2)].some((k) => keys.includes(k)),
        ),
      );
      const merged = [t, ...hits.flat()];
      for (const h of hits) comps.splice(comps.indexOf(h), 1);
      comps.push(merged);
    }
    for (const comp of comps) {
      // Directed CCW edges; interior edges cancel against their reverse.
      const pts = new Map<string, V3>();
      const directed: [string, string][] = [];
      for (const t of comp) {
        let v: V3[] = [
          [t.x0, t.y0, t.z0 - ground],
          [t.x1, t.y1, t.z1 - ground],
          [t.x2, t.y2, t.z2 - ground],
        ];
        if (signedArea(v.map((p) => [p[0], p[1]] as const)) < 0) v = v.reverse();
        const ks = v.map((p) => {
          const k = vk(p[0], p[1], p[2] + ground);
          pts.set(k, p);
          return k;
        });
        for (let i = 0; i < 3; i++) directed.push([ks[i]!, ks[(i + 1) % 3]!]);
      }
      const set = new Set(directed.map(([a, b]) => `${a}>${b}`));
      const boundary = directed.filter(([a, b]) => !set.has(`${b}>${a}`));
      const next = new Map(boundary.map(([a, b]) => [a, b]));
      const start = boundary[0]![0];
      const ring: V3[] = [];
      let cur = start;
      do {
        ring.push(pts.get(cur)!);
        cur = next.get(cur)!;
      } while (cur !== start && ring.length <= boundary.length);
      // Drop collinear points (straight runs split by triangulation).
      const clean = ring.filter((p, i) => {
        const a = ring[(i - 1 + ring.length) % ring.length]!;
        const b = ring[(i + 1) % ring.length]!;
        const cross = (p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0]);
        return Math.abs(cross) > 0.05 || Math.abs(p[2] - (a[2] + b[2]) / 2) > 0.05;
      });
      facets.push({ id: `F${facets.length + 1}`, vertices: clean });
    }
  }
  // Largest facets first, then renumber.
  facets.sort(
    (a, b) =>
      Math.abs(signedArea(b.vertices.map((p) => [p[0], p[1]] as const))) -
      Math.abs(signedArea(a.vertices.map((p) => [p[0], p[1]] as const))),
  );
  facets.forEach((f, i) => (f.id = `F${i + 1}`));
  return { facets, ground };
}

function pilliroo(repoRoot: string): RoofFixture {
  const raw = JSON.parse(
    readFileSync(resolve(repoRoot, 'docs/prototypes/pilliroo-3d/lod2.json'), 'utf8'),
  ) as {
    ehr: string;
    particles: Lod2Particle[];
  }[];
  const building = raw.find((b) => b.ehr === '121388566');
  if (!building) throw new Error('Pilliroo tn 11 not found in lod2.json');
  const { facets } = pillirooFacets(building.particles);
  // Eave height for downpipes: length-weighted mean of the lowest edge of each sloped facet ≈ main eaves.
  const sloped = facets.filter((f) => {
    const z = f.vertices.map((p) => p[2]);
    return Math.max(...z) - Math.min(...z) > 1;
  });
  const eaveZ = sloped.map((f) => Math.min(...f.vertices.map((p) => p[2])));
  const eaveHeightM = eaveZ.length ? eaveZ.reduce((s, z) => s + z, 0) / eaveZ.length : null;
  return {
    id: 'pilliroo-11',
    label: 'Pilliroo tn 11, Tammiste (EHR LOD2)',
    model: {
      facets,
      obstacles: [],
      footprint: PILLIROO_FOOTPRINT,
      eaveHeightM,
      source: { provider: 'lod2-ee', quality: 'high', capturedAt: null },
      obstaclesKnown: false,
    },
  };
}

export function allRoofs(repoRoot: string): RoofFixture[] {
  return [
    gable(0, 'gable-10x8-30', 'Viilkatus 10 × 8 m, 30°', false),
    hip(1),
    lShape(2),
    flat(3),
    gable(4, 'gable-chimney', 'Viilkatus 10 × 8 m, 30°, korstnaga', true),
    pilliroo(repoRoot),
  ];
}

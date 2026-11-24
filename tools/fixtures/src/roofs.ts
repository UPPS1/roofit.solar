// Roof models for the contract fixtures: the five synthetic test roofs (docs/domain/roof-measurements.md §6)
// and one real house (Pilliroo tn 11, EHR LOD2 from the Maa- ja Ruumiamet 3D twin API).
// Models use the @roofit/roof-geometry `RoofModel` type, so fixtures = what the API will return (CC-2).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ensureCounterClockwise,
  lod2ToRoofModel,
  signedArea2,
  toLocal,
  type RoofModel,
  type Vec2,
  type Vec3,
} from '@roofit/roof-geometry';

export interface RoofFixture {
  id: string;
  label: string;
  model: RoofModel;
}

const SYNTHETIC_SOURCE = { provider: 'fixture', quality: 'high', capturedAt: null } as const;
const tan = (deg: number) => Math.tan((deg * Math.PI) / 180);
const ccw = (vs: Vec3[]): Vec3[] => ensureCounterClockwise(vs);

// Synthetic roofs sit in Tartu (EPSG:3301), 80 m apart.
const BASE_X = 659000;
const BASE_Y = 6471000;
const at = (k: number) => {
  const ox = BASE_X + k * 80;
  const p3 = (x: number, y: number, z: number): Vec3 => ({ x: ox + x, y: BASE_Y + y, z });
  const p2 = (x: number, y: number): Vec3 => ({ x: ox + x, y: BASE_Y + y, z: 0 });
  return { p3, p2 };
};

function synthetic(
  id: string,
  label: string,
  facets: RoofModel['facets'],
  footprint: Vec3[],
  obstacles: RoofModel['obstacles'] = [],
): RoofFixture {
  return {
    id,
    label,
    model: {
      facets: facets.map((f) => ({ id: f.id, vertices: ccw(f.vertices) })),
      obstacles,
      footprint: ccw(footprint),
      groundZ: 0,
      source: SYNTHETIC_SOURCE,
      heightsKnown: true,
      obstaclesKnown: true,
    },
  };
}

function gable(k: number, id: string, label: string, withChimney: boolean): RoofFixture {
  const { p3, p2 } = at(k);
  const e = 3;
  const r = e + 4 * tan(30);
  return synthetic(
    id,
    label,
    [
      { id: 'F1', vertices: [p3(0, 0, e), p3(10, 0, e), p3(10, 4, r), p3(0, 4, r)] }, // south
      { id: 'F2', vertices: [p3(0, 4, r), p3(10, 4, r), p3(10, 8, e), p3(0, 8, e)] }, // north
    ],
    [p2(0, 0), p2(10, 0), p2(10, 8), p2(0, 8)],
    withChimney
      ? [
          {
            id: 'O1',
            type: 'chimney',
            footprint: [p2(2.7, 1.7), p2(3.3, 1.7), p2(3.3, 2.3), p2(2.7, 2.3)],
            heightM: 1,
          },
        ]
      : [],
  );
}

function hip(k: number): RoofFixture {
  const { p3, p2 } = at(k);
  const e = 3;
  const r = e + 4 * tan(25);
  return synthetic(
    'hip-12x8-25',
    'Kelpkatus 12 × 8 m, 25°',
    [
      { id: 'F1', vertices: [p3(0, 0, e), p3(12, 0, e), p3(8, 4, r), p3(4, 4, r)] }, // south
      { id: 'F2', vertices: [p3(12, 0, e), p3(12, 8, e), p3(8, 4, r)] }, // east
      { id: 'F3', vertices: [p3(12, 8, e), p3(0, 8, e), p3(4, 4, r), p3(8, 4, r)] }, // north
      { id: 'F4', vertices: [p3(0, 8, e), p3(0, 0, e), p3(4, 4, r)] }, // west
    ],
    [p2(0, 0), p2(12, 0), p2(12, 8), p2(0, 8)],
  );
}

/** Main wing 10 × 8 m (ridge along x) + wing 8 m wide, 6 m long to the south (ridge along y), 35°. */
function lShape(k: number): RoofFixture {
  const { p3, p2 } = at(k);
  const e = 3;
  const r = e + 4 * tan(35);
  return synthetic(
    'l-shape-valley',
    'L-kujuline viilkatus, tiivad 10 × 8 ja 6 × 8 m, 35°',
    [
      // Main north; the ridge is split at x = 6 where the wing ridge meets it.
      { id: 'F1', vertices: [p3(0, 4, r), p3(6, 4, r), p3(10, 4, r), p3(10, 8, e), p3(0, 8, e)] },
      { id: 'F2', vertices: [p3(0, 0, e), p3(2, 0, e), p3(6, 4, r), p3(0, 4, r)] }, // main south, west part
      { id: 'F3', vertices: [p3(10, 0, e), p3(10, 4, r), p3(6, 4, r)] }, // main south, east part
      { id: 'F4', vertices: [p3(2, -6, e), p3(6, -6, r), p3(6, 4, r), p3(2, 0, e)] }, // wing west
      { id: 'F5', vertices: [p3(6, -6, r), p3(10, -6, e), p3(10, 0, e), p3(6, 4, r)] }, // wing east
    ],
    [p2(0, 0), p2(2, 0), p2(2, -6), p2(10, -6), p2(10, 8), p2(0, 8)],
  );
}

function flat(k: number): RoofFixture {
  const { p3, p2 } = at(k);
  const e = 3;
  const top = e + 10 * tan(2);
  return synthetic(
    'flat-15x10',
    'Lamekatus 15 × 10 m, 2°',
    [{ id: 'F1', vertices: [p3(0, 0, e), p3(15, 0, e), p3(15, 10, top), p3(0, 10, top)] }],
    [p2(0, 0), p2(15, 0), p2(15, 10), p2(0, 10)],
  );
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

/** EHR building footprint (EHR 121388566), EPSG:3301 — used for the map candidate, not the measurement. */
export const PILLIROO_EHR_FOOTPRINT: Vec2[] = [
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
].map(([x, y]) => ({ x: x!, y: y! }));
/** Neighbour (Pilliroo tn 9, EHR 121413139) — second building candidate on the map. */
export const PILLIROO9_FOOTPRINT: Vec2[] = [
  [533449.45, 6469618.61],
  [533442.85, 6469610.8],
  [533446.37, 6469607.83],
  [533443.59, 6469604.54],
  [533450.58, 6469598.64],
  [533453.19, 6469601.73],
  [533459.83, 6469596.11],
  [533466.6, 6469604.11],
].map(([x, y]) => ({ x: x!, y: y! }));

const vkey = (p: Vec3) => `${Math.round(p.x * 20)},${Math.round(p.y * 20)},${Math.round(p.z * 20)}`;
const corners = (t: Lod2Particle, ground: number): Vec3[] => [
  { x: t.x0, y: t.y0, z: t.z0 - ground },
  { x: t.x1, y: t.y1, z: t.z1 - ground },
  { x: t.x2, y: t.y2, z: t.z2 - ground },
];

/** Outline of a connected triangle set: interior edges cancel against their reverse. */
function outline(tris: Vec3[][]): Vec3[] {
  const pts = new Map<string, Vec3>();
  const directed: [string, string][] = [];
  for (const t of tris) {
    const v = ensureCounterClockwise(t);
    const ks = v.map((p) => {
      const k = vkey(p);
      pts.set(k, p);
      return k;
    });
    for (let i = 0; i < 3; i++) directed.push([ks[i]!, ks[(i + 1) % 3]!]);
  }
  const set = new Set(directed.map(([a, b]) => `${a}>${b}`));
  const boundary = directed.filter(([a, b]) => !set.has(`${b}>${a}`));
  const next = new Map(boundary.map(([a, b]) => [a, b]));
  const start = boundary[0]![0];
  const ring: Vec3[] = [];
  let cur = start;
  do {
    ring.push(pts.get(cur)!);
    cur = next.get(cur)!;
  } while (cur !== start && ring.length <= boundary.length);
  // Drop collinear points (straight runs split by the triangulation).
  return ring.filter((p, i) => {
    const a = ring[(i - 1 + ring.length) % ring.length]!;
    const b = ring[(i + 1) % ring.length]!;
    const cross = (p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x);
    return Math.abs(cross) > 0.05 || Math.abs(p.z - (a.z + b.z) / 2) > 0.05;
  });
}

/** Split triangles into connected components (shared vertices). */
function components(tris: Vec3[][]): Vec3[][][] {
  const comps: Vec3[][][] = [];
  for (const t of tris) {
    const keys = t.map(vkey);
    const hits = comps.filter((c) => c.some((o) => o.some((p) => keys.includes(vkey(p)))));
    const merged = [t, ...hits.flat()];
    for (const h of hits) comps.splice(comps.indexOf(h), 1);
    comps.push(merged);
  }
  return comps;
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
  const ps = building.particles;
  const ground = Math.min(...ps.flatMap((p) => [p.z0, p.z1, p.z2]));

  // Roof facets: group by plane (pitch 2°, azimuth 10°; near-flat by height 0.5 m), split, outline.
  const groups = new Map<string, Vec3[][]>();
  for (const p of ps.filter((q) => q.nz > 0.1)) {
    const pitch = (Math.acos(Math.min(1, p.nz)) * 180) / Math.PI;
    const az = ((Math.atan2(p.nx, p.ny) * 180) / Math.PI + 360) % 360;
    const k =
      pitch < 5
        ? `flat|${Math.round((p.z0 + p.z1 + p.z2) / 3 / 0.5)}`
        : `${Math.round(pitch / 2)}|${Math.round(az / 10) % 36}`;
    groups.set(k, [...(groups.get(k) ?? []), corners(p, ground)]);
  }
  const facets = [...groups.values()]
    .flatMap(components)
    .map((c) => outline(c))
    .sort((a, b) => Math.abs(signedArea2(b)) - Math.abs(signedArea2(a)))
    .map((vertices, i) => ({ id: `F${i + 1}`, vertices: ensureCounterClockwise(vertices) }));

  // Footprint from the LOD2 ground surface (same source as the roof; CC-2 point 4), z = 0.
  const floor = ps.filter((q) => q.nz < -0.1).map((p) => corners(p, ground).map((v) => ({ ...v, z: 0 })));
  const footprint = ensureCounterClockwise(outline(floor));

  return {
    id: 'pilliroo-11',
    label: 'Pilliroo tn 11, Tammiste (EHR LOD2)',
    model: {
      facets,
      obstacles: [],
      footprint,
      groundZ: ground,
      source: { provider: 'lod2-ee', quality: 'high', capturedAt: null },
      heightsKnown: true,
      obstaclesKnown: false,
    },
  };
}

type ShowcaseWall = { id: string; start: [number, number]; end: [number, number]; heightM: number };

/**
 * Teksi tn 27, Aespa (EHR 120667867): the showcase house with seven customer photos. There is no LOD2
 * file for it in the repo, so the roof is rebuilt from the showcase facade (apps/api/src/showcase), whose
 * walls carry the LOD2 corners and heights, and from the photos:
 * - the gable walls are split where the ridge meets them (SW-4|SW-5 and NE-6|NE-3), so the ridge runs
 *   between those two points — off centre, the north-west slope also covers the veranda;
 * - the eaves are the long walls' heights (NW-1, SE-2); a gable half is a trapezoid from eave to ridge,
 *   so its mean height gives the ridge (2·h − eave, averaged over the four halves: ~5.86 m, ~30°);
 * - the chimney stands on the south-east slope about 3 m from the north-east gable (photos).
 */
export function teksi27(repoRoot: string): RoofFixture {
  const facade = JSON.parse(
    readFileSync(resolve(repoRoot, 'apps/api/src/showcase/ehr-120667867.json'), 'utf8'),
  ) as { walls: ShowcaseWall[] };
  const wall = (id: string) => {
    const w = facade.walls.find((x) => x.id === id);
    if (!w) throw new Error(`Teksi tn 27: wall ${id} missing in the showcase facade`);
    return w;
  };
  const p = (lonLat: [number, number]) => toLocal(lonLat);
  const north = p(wall('NW-1').start);
  const west = p(wall('NW-1').end);
  const ridgeSw = p(wall('SW-4').end);
  const south = p(wall('SW-5').end);
  const east = p(wall('SE-2').end);
  const ridgeNe = p(wall('NE-6').end);
  const eaveNw = wall('NW-1').heightM;
  const eaveSe = wall('SE-2').heightM;
  const halves: [string, number][] = [
    ['SW-4', eaveNw],
    ['NE-3', eaveNw],
    ['SW-5', eaveSe],
    ['NE-6', eaveSe],
  ];
  const ridge = halves.reduce((s, [id, eave]) => s + 2 * wall(id).heightM - eave, 0) / halves.length;
  const at = (v: Vec2, z: number): Vec3 => ({ x: v.x, y: v.y, z });

  // Chimney: 3 m from the north-east gable along the ridge, 0.15–0.75 m down the south-east slope.
  const len = Math.hypot(ridgeSw.x - ridgeNe.x, ridgeSw.y - ridgeNe.y);
  const u = { x: (ridgeSw.x - ridgeNe.x) / len, y: (ridgeSw.y - ridgeNe.y) / len };
  const toSe = (east.x - ridgeNe.x) * -u.y + (east.y - ridgeNe.y) * u.x > 0 ? 1 : -1;
  const n = { x: -u.y * toSe, y: u.x * toSe };
  const chimney = (along: number, across: number): Vec3 => ({
    x: ridgeNe.x + u.x * along + n.x * across,
    y: ridgeNe.y + u.y * along + n.y * across,
    z: 0,
  });

  return {
    id: 'teksi-27',
    label: 'Teksi tn 27, Aespa (seinad LOD2, katus fotodelt)',
    model: {
      facets: [
        {
          id: 'F1',
          vertices: ccw([at(north, eaveNw), at(west, eaveNw), at(ridgeSw, ridge), at(ridgeNe, ridge)]),
        },
        {
          id: 'F2',
          vertices: ccw([at(ridgeSw, ridge), at(south, eaveSe), at(east, eaveSe), at(ridgeNe, ridge)]),
        },
      ],
      obstacles: [
        {
          id: 'O1',
          type: 'chimney',
          footprint: ccw([chimney(2.7, 0.15), chimney(3.3, 0.15), chimney(3.3, 0.75), chimney(2.7, 0.75)]),
          heightM: 0.9,
        },
      ],
      footprint: ccw([north, west, ridgeSw, south, east, ridgeNe].map((v) => at(v, 0))),
      groundZ: 0,
      source: { provider: 'photos', quality: 'medium', capturedAt: null },
      heightsKnown: true,
      obstaclesKnown: true,
    },
  };
}

/**
 * Loode tn 3, Karksi-Nuia (EHR 117007137): the Maa- ja Ruumiamet LOD2 building (from the airborne
 * laser scan) as imported, plus what LOD2 leaves out, placed by the elevation drawings: the brick
 * chimney (0.65 × 2.05 m, from the ridge down the south slope, 0.9 m above the ridge), the roof hatch
 * west of it, and a metal flue at the north-east corner of the flat roof.
 * Along the ridge the LOD2 roof starts 0.615 m before the real west wall (the gable overhang).
 */
export function loode3Karksi(repoRoot: string): RoofFixture {
  const model = lod2ToRoofModel(
    readFileSync(resolve(repoRoot, 'tools/fixtures/data/loode-3-karksi.gml'), 'utf8'),
    { asOf: '2026-11-24' },
  );
  const all = model.facets.flatMap((f) => f.vertices);
  const top = Math.max(...all.map((v) => v.z));
  const ridge = all.filter((v) => v.z > top - 0.05).sort((a, b) => a.x - b.x);
  const west = ridge[0]!;
  const east = ridge[ridge.length - 1]!;
  const len = Math.hypot(east.x - west.x, east.y - west.y);
  const u = { x: (east.x - west.x) / len, y: (east.y - west.y) / len };
  const south = { x: u.y, y: -u.x }; // ridge runs west → east, so right of it is south
  // a box `along` m from the west end of the ridge, `from`–`to` m down the south slope (plan)
  const box = (along: number, width: number, from: number, to: number): Vec3[] => {
    const at = (a: number, d: number): Vec3 => ({
      x: west.x + u.x * a + south.x * d,
      y: west.y + u.y * a + south.y * d,
      z: 0,
    });
    return ccw([
      at(along - width / 2, from),
      at(along + width / 2, from),
      at(along + width / 2, to),
      at(along - width / 2, to),
    ]);
  };
  // the flue: 0.7 m in from the east and 1.0 m in from the north edge of the flat roof
  const flat = model.facets.find((f) => Math.max(...f.vertices.map((v) => v.z)) < top - 2)!;
  const ne = flat.vertices.reduce((a, b) => (b.x + b.y > a.x + a.y ? b : a));
  const flue: Vec3[] = ccw([
    { x: ne.x - 0.85, y: ne.y - 1.15, z: 0 },
    { x: ne.x - 0.55, y: ne.y - 1.15, z: 0 },
    { x: ne.x - 0.55, y: ne.y - 0.85, z: 0 },
    { x: ne.x - 0.85, y: ne.y - 0.85, z: 0 },
  ]);
  const wallStart = 0.615;
  return {
    id: 'loode-3-karksi',
    label: 'Loode tn 3, Karksi-Nuia (EHR LOD2 + joonised + kliendi fotod)',
    model: {
      ...model,
      obstacles: [
        { id: 'O1', type: 'chimney', footprint: box(wallStart + 6.93, 0.65, 0.05, 2.05), heightM: 1.9 },
        { id: 'O2', type: 'skylight', footprint: box(wallStart + 5.87, 0.84, 0.15, 0.8), heightM: 0.15 },
        { id: 'O3', type: 'vent', footprint: flue, heightM: 1.1 },
      ],
      obstaclesKnown: true,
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

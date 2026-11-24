// Adapter `lod2-ee`: Estonian Land and Spatial Development Board LOD2 building model → RoofModel.
// Decision and requirements: docs/decisions/0001-roof-data-source.md ("Tagajärjed").
// Pure: takes the CityGML text of one `bldg:Building` (or the parsed form), no I/O.
import { equalizeGables } from '../gable-symmetry';
import { GeometryError } from '../facet';
import { signedArea2 } from '../geojson';
import type { RoofFacetInput, RoofModel, SourceQuality, Vec3 } from '../types';

export const LOD2_PROVIDER = 'lod2-ee';

/** One LOD2 building as parsed from CityGML. Coordinates are EPSG:3301 (x = east, y = north), z absolute (EH2000). */
export type Lod2Building = {
  gmlId: string | null;
  ehrCode: string | null;
  adsOid: string | null;
  etakId: string | null;
  /** `als_aasta`, e.g. "2020 madal" — year and flight type of the laser scan the model was built from. */
  alsYear: string | null;
  /** `lod2_muutmisaeg`, date the model was (re)built. */
  lod2Modified: string | null;
  measuredHeightM: number | null;
  /** Exterior rings of all surfaces (walls, ground, roof), open, in source order. */
  surfaces: Vec3[][];
  /** Number of interior rings (holes) that were ignored. */
  droppedHoles: number;
};

export type Lod2Options = {
  /** Reference date (YYYY-MM-DD) for the data age → quality rule (roof-measurements.md §4). Required: the package is deterministic. */
  asOf: string;
  /** Data older than this many years is `medium` quality (§4). Default 5. */
  maxAgeYearsForHigh?: number;
  /**
   * Equal gable slopes (§3.6): a gable pair whose slopes differ a little is cut to the shorter one.
   * Default true; pass false when a photo or the laser scan shows one slope really is longer.
   */
  equalGables?: boolean;
  /** Surfaces steeper than this are walls. Default 80°. */
  wallPitchDeg?: number;
  /** Adjacent roof polygons whose planes differ by less than this are merged into one facet. Default 3°. */
  mergeAngleDeg?: number;
  /** Shared-vertex tolerance. Default 0.05 m. */
  vertexToleranceM?: number;
};

const DEFAULTS = { maxAgeYearsForHigh: 5, wallPitchDeg: 80, mergeAngleDeg: 3, vertexToleranceM: 0.05 };

// ---------- CityGML parsing (prefix-agnostic, regular structure of the Land Board files) ----------

const tag = (name: string) => `(?:[A-Za-z_][\\w.-]*:)?${name}`;

function firstText(xml: string, name: string): string | null {
  const m = new RegExp(`<${tag(name)}(?:\\s[^>]*)?>([^<]*)</${tag(name)}>`).exec(xml);
  return m ? m[1]!.trim() : null;
}

function genAttribute(xml: string, attr: string): string | null {
  const m = new RegExp(
    `<${tag('(?:string|int|double|date)Attribute')}\\s[^>]*name="${attr}"[^>]*>\\s*<${tag('value')}>([^<]*)</`,
  ).exec(xml);
  return m ? m[1]!.trim() : null;
}

function externalReferences(xml: string): Map<string, string> {
  const out = new Map<string, string>();
  const re = new RegExp(`<${tag('externalReference')}>([\\s\\S]*?)</${tag('externalReference')}>`, 'g');
  for (const m of xml.matchAll(re)) {
    const system = firstText(m[1]!, 'informationSystem');
    const name = firstText(m[1]!, 'name');
    if (system && name) out.set(system, name);
  }
  return out;
}

function parsePosList(text: string): Vec3[] {
  const v = text.trim().split(/\s+/).map(Number);
  if (v.length % 3 !== 0 || v.some((n) => !Number.isFinite(n))) {
    throw new GeometryError('posList is not a list of 3D coordinates');
  }
  const pts: Vec3[] = [];
  // Land Board LOD2 posList order is northing, easting, height (EPSG:3301 axis order).
  for (let i = 0; i < v.length; i += 3) {
    const p = { x: v[i + 1]!, y: v[i]!, z: v[i + 2]! };
    // the files repeat vertices exactly (zero-length segments): drop them, this is not a repair
    const last = pts[pts.length - 1];
    if (last && Math.hypot(last.x - p.x, last.y - p.y, last.z - p.z) < 0.001) continue;
    pts.push(p);
  }
  while (pts.length > 1) {
    const a = pts[0]!;
    const b = pts[pts.length - 1]!;
    if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.001) pts.pop();
    else break;
  }
  return pts;
}

/** Parses the CityGML text of one `bldg:Building`. Throws `GeometryError` for unusable input. */
export function parseLod2CityGml(xml: string): Lod2Building {
  if (!new RegExp(`<${tag('Building')}[\\s>]`).test(xml)) throw new GeometryError('no Building element');
  const refs = externalReferences(xml);
  const find = (needle: string) => [...refs].find(([k]) => k.includes(needle))?.[1] ?? null;
  const height = firstText(xml, 'measuredHeight');
  const gmlId = /<(?:[\w.-]+:)?Building\s[^>]*?(?:[\w.-]+:)?id="([^"]+)"/.exec(xml)?.[1] ?? null;

  const surfaces: Vec3[][] = [];
  let droppedHoles = 0;
  const polyRe = new RegExp(`<${tag('Polygon')}[\\s>][\\s\\S]*?</${tag('Polygon')}>`, 'g');
  for (const m of xml.matchAll(polyRe)) {
    const poly = m[0];
    const ext = new RegExp(`<${tag('exterior')}>[\\s\\S]*?<${tag('posList')}[^>]*>([^<]*)</`).exec(poly);
    if (!ext) throw new GeometryError('polygon without exterior ring');
    surfaces.push(parsePosList(ext[1]!));
    droppedHoles += (poly.match(new RegExp(`<${tag('interior')}>`, 'g')) ?? []).length;
  }
  if (surfaces.length === 0) throw new GeometryError('building has no surfaces');

  return {
    gmlId,
    ehrCode: find('ehr.ee'),
    adsOid: find('adsavalik'),
    etakId: find('topograafiline') ?? find('Topograafilised'),
    alsYear: genAttribute(xml, 'als_aasta'),
    lod2Modified: genAttribute(xml, 'lod2_muutmisaeg'),
    measuredHeightM: height === null ? null : Number(height),
    surfaces,
    droppedHoles,
  };
}

// ---------- Geometry ----------

type Plane = { n: [number, number, number]; d: number }; // n·p = d, n unit, n.z ≥ 0

function newellPlane(ring: ReadonlyArray<Vec3>): Plane | null {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    nx += (a.y - b.y) * (a.z + b.z);
    ny += (a.z - b.z) * (a.x + b.x);
    nz += (a.x - b.x) * (a.y + b.y);
    cx += a.x;
    cy += a.y;
    cz += a.z;
  }
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-9) return null;
  const s = nz < 0 ? -1 : 1;
  const n: [number, number, number] = [(s * nx) / len, (s * ny) / len, (s * nz) / len];
  const k = ring.length;
  return { n, d: (n[0] * cx + n[1] * cy + n[2] * cz) / k };
}

const pitchOf = (p: Plane) => (Math.acos(Math.min(1, p.n[2])) * 180) / Math.PI;
const angleBetween = (a: Plane, b: Plane) =>
  (Math.acos(Math.min(1, Math.abs(a.n[0] * b.n[0] + a.n[1] * b.n[1] + a.n[2] * b.n[2]))) * 180) / Math.PI;

const key = (p: Vec3, tol: number) =>
  `${Math.round(p.x / tol)},${Math.round(p.y / tol)},${Math.round(p.z / tol)}`;
const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Splits ring segments at vertices of the other rings that lie on them (T-junctions). */
function splitRings(rings: Vec3[][], tol: number): Vec3[][] {
  const all = rings.flat();
  return rings.map((ring) => {
    const out: Vec3[] = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      out.push(a);
      const len = dist(a, b);
      const cuts: { t: number; p: Vec3 }[] = [];
      for (const p of all) {
        const t =
          ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y) + (p.z - a.z) * (b.z - a.z)) /
          (len * len || 1);
        if (t * len <= tol || (1 - t) * len <= tol) continue;
        const c = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), z: a.z + t * (b.z - a.z) };
        if (dist(c, p) < tol) cuts.push({ t, p });
      }
      cuts.sort((u, v) => u.t - v.t);
      for (const c of cuts) if (dist(out[out.length - 1]!, c.p) >= tol) out.push(c.p);
    }
    return out;
  });
}

/** Removes vertices that lie on the straight line between their neighbours. */
function dropCollinear(ring: Vec3[], tol: number): Vec3[] {
  let out = ring;
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i - 1 + out.length) % out.length]!;
      const p = out[i]!;
      const b = out[(i + 1) % out.length]!;
      const len = dist(a, b);
      if (len === 0) continue;
      const t =
        ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y) + (p.z - a.z) * (b.z - a.z)) / (len * len);
      const c = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), z: a.z + t * (b.z - a.z) };
      if (t > 0 && t < 1 && dist(c, p) < tol) {
        out = out.filter((_, k) => k !== i);
        changed = true;
        break;
      }
    }
  }
  return out;
}

/**
 * Merges a group of edge-connected coplanar rings into one ring: shared (opposite) edges cancel,
 * the remaining boundary edges are chained. Returns the largest loop and whether others were dropped.
 */
function unionRings(rings: Vec3[][], tol: number): { ring: Vec3[]; droppedLoops: number } {
  if (rings.length === 1) return { ring: rings[0]!, droppedLoops: 0 };
  // orient all counter-clockwise from above so shared edges run in opposite directions
  const ccw = rings.map((r) => (signedArea2(r) > 0 ? r : [...r].reverse()));
  const edges = new Map<string, { a: Vec3; b: Vec3; count: number }>();
  for (const r of ccw) {
    for (let i = 0; i < r.length; i++) {
      const a = r[i]!;
      const b = r[(i + 1) % r.length]!;
      const fwd = `${key(a, tol)}>${key(b, tol)}`;
      const rev = `${key(b, tol)}>${key(a, tol)}`;
      const opposite = edges.get(rev);
      if (opposite && opposite.count > 0) opposite.count--;
      else {
        const e = edges.get(fwd);
        if (e) e.count++;
        else edges.set(fwd, { a, b, count: 1 });
      }
    }
  }
  const boundary = [...edges.values()].flatMap((e) =>
    Array.from({ length: e.count }, () => ({ a: e.a, b: e.b })),
  );
  const byStart = new Map<string, { a: Vec3; b: Vec3 }[]>();
  for (const e of boundary) {
    const k = key(e.a, tol);
    byStart.set(k, [...(byStart.get(k) ?? []), e]);
  }
  const loops: Vec3[][] = [];
  const used = new Set<{ a: Vec3; b: Vec3 }>();
  for (const start of boundary) {
    if (used.has(start)) continue;
    const loop: Vec3[] = [];
    let e: { a: Vec3; b: Vec3 } | undefined = start;
    while (e && !used.has(e)) {
      used.add(e);
      loop.push(e.a);
      e = (byStart.get(key(e.b, tol)) ?? []).find((x) => !used.has(x));
    }
    if (loop.length >= 3) loops.push(loop);
  }
  if (loops.length === 0) throw new GeometryError('merged facet has no boundary');
  loops.sort((u, v) => Math.abs(signedArea2(v)) - Math.abs(signedArea2(u)));
  return { ring: loops[0]!, droppedLoops: loops.length - 1 };
}

function qualityFor(alsYear: number | null, asOf: string, maxAge: number): SourceQuality {
  if (alsYear === null) return 'medium';
  const asOfDate = new Date(`${asOf}T00:00:00Z`);
  if (Number.isNaN(asOfDate.getTime())) throw new RangeError(`asOf must be YYYY-MM-DD, got ${asOf}`);
  const captured = Date.UTC(alsYear, 0, 1);
  const ageYears = (asOfDate.getTime() - captured) / (365.25 * 24 * 3600 * 1000);
  return ageYears > maxAge ? 'medium' : 'high';
}

/**
 * LOD2 building → RoofModel (ADR 0001 "Tagajärjed"):
 * 1. surfaces are classified by their normal: steeper than `wallPitchDeg` = wall, the lowest
 *    horizontal surfaces = ground (footprint), the rest = roof;
 * 2. heights become heights above ground (`groundZ` = ground surface height, EH2000);
 * 3. edge-connected roof polygons whose planes differ by < `mergeAngleDeg` are merged into one facet;
 * 4. `source`: provider `lod2-ee`, `capturedAt` = laser scan year as YYYY-01-01, quality by age (§4);
 * 5. `obstaclesKnown: false` (LOD2 has no chimneys or skylights).
 * Throws `GeometryError` when there is no usable roof (→ GEOMETRY_INVALID).
 */
export function lod2ToRoofModel(input: Lod2Building | string, options: Lod2Options): RoofModel {
  const b = typeof input === 'string' ? parseLod2CityGml(input) : input;
  const o = { ...DEFAULTS, ...options };
  const tol = o.vertexToleranceM;

  const planes = b.surfaces.map(newellPlane);
  const zMin = Math.min(...b.surfaces.flat().map((v) => v.z));
  const isGround = (i: number) => {
    const p = planes[i];
    return (
      p !== null &&
      p !== undefined &&
      pitchOf(p) < 1 &&
      Math.max(...b.surfaces[i]!.map((v) => v.z)) - zMin < 0.5
    );
  };
  const ground = b.surfaces.filter((_, i) => isGround(i));
  const roofIdx = b.surfaces
    .map((_, i) => i)
    .filter((i) => planes[i] !== null && !isGround(i) && pitchOf(planes[i]!) <= o.wallPitchDeg);
  if (roofIdx.length === 0) throw new GeometryError('LOD2 building has no roof surfaces');

  const groundZ = ground.length ? ground.flat().reduce((s, v) => s + v.z, 0) / ground.flat().length : zMin;

  // group edge-connected, nearly coplanar roof polygons (union–find)
  const rings = splitRings(
    roofIdx.map((i) => b.surfaces[i]!),
    tol,
  );
  const parent = roofIdx.map((_, k) => k);
  const findRoot = (k: number): number => (parent[k] === k ? k : (parent[k] = findRoot(parent[k]!)));
  const edgeOwners = new Map<string, number[]>();
  rings.forEach((r, k) => {
    for (let i = 0; i < r.length; i++) {
      const a = key(r[i]!, tol);
      const c = key(r[(i + 1) % r.length]!, tol);
      const e = a < c ? `${a}|${c}` : `${c}|${a}`;
      edgeOwners.set(e, [...(edgeOwners.get(e) ?? []), k]);
    }
  });
  for (const owners of edgeOwners.values()) {
    if (owners.length !== 2) continue;
    const [u, v] = owners as [number, number];
    if (angleBetween(planes[roofIdx[u]!]!, planes[roofIdx[v]!]!) < o.mergeAngleDeg) {
      parent[findRoot(u)] = findRoot(v);
    }
  }
  const groups = new Map<number, Vec3[][]>();
  rings.forEach((r, k) => {
    const root = findRoot(k);
    groups.set(root, [...(groups.get(root) ?? []), r]);
  });

  let repaired = b.droppedHoles > 0;
  const facets: RoofFacetInput[] = [];
  for (const group of groups.values()) {
    const { ring, droppedLoops } = unionRings(group, tol);
    if (droppedLoops > 0) repaired = true;
    const clean = dropCollinear(ring, 0.01);
    facets.push({
      id: `F${facets.length + 1}`,
      vertices: clean.map((v) => ({ x: v.x, y: v.y, z: v.z - groundZ })),
    });
  }

  // footprint: largest ground surface; fall back to the plan outline of the largest roof facet
  const footprintSrc = ground.length
    ? ground.reduce((best, g) => (Math.abs(signedArea2(g)) > Math.abs(signedArea2(best)) ? g : best))
    : facets.reduce((best, f) =>
        Math.abs(signedArea2(f.vertices)) > Math.abs(signedArea2(best.vertices)) ? f : best,
      ).vertices;

  const year = b.alsYear ? Number(/\d{4}/.exec(b.alsYear)?.[0]) || null : null;
  const model: RoofModel = {
    facets,
    obstacles: [],
    footprint: footprintSrc.map((v) => ({ x: v.x, y: v.y, z: 0 })),
    groundZ,
    source: {
      provider: LOD2_PROVIDER,
      quality: qualityFor(year, o.asOf, o.maxAgeYearsForHigh),
      capturedAt: year ? `${year}-01-01` : null,
    },
    heightsKnown: true,
    obstaclesKnown: false,
    repaired,
  };
  if (options.equalGables === false) return model;
  const equal = equalizeGables(model);
  return equal.changes.length > 0 ? { ...equal.model, repaired: true } : model;
}

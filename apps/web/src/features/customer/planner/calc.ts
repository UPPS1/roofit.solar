// Planner calculations (pure, unit-tested). Quantities come from the measurement and the API's layout;
// no prices are preset anywhere: a price is null until someone types it in, and a sum is null ("X")
// until every price it needs is there.
import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import {
  heightLookup,
  measurementProjection,
  outerRing,
  type Vec3,
  type XY,
} from '@/components/roof/plan-geometry';
import type { CatalogProduct, CatalogVariant } from './catalog';

type Measurement = Pick<RoofMeasurement, 'facets' | 'edges' | 'building' | 'totals' | 'drainage'>;

const NORTH = new Set(['N', 'NE', 'NW']);

// ---------- prices ----------

/** Entered prices: "3000.00 €" (point for cents, no thousands separator); missing ones "X". */
export function eur(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return 'X';
  return `${v < 0 ? '-' : ''}${Math.abs(v).toFixed(2)} €`;
}

/** "12500,5" or "12 500.50" → 12500.5; empty or not a number → null. */
export function parsePrice(text: string): number | null {
  const t = text.replace(/\s/g, '').replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** null as soon as one part is unknown. */
export const sumKnown = (parts: readonly (number | null)[]): number | null =>
  parts.some((x) => x == null) ? null : (parts as number[]).reduce((a, b) => a + b, 0);

/** rate × quantity; nothing to pay for a zero quantity, unknown while the rate is missing. */
export const times = (rate: number | null, qty: number): number | null =>
  qty === 0 ? 0 : rate == null ? null : rate * qty;

// ---------- roof ----------

/** Pitch of the largest sloped surface (flat roof: the first surface's pitch). */
export function mainPitch(m: Pick<RoofMeasurement, 'facets'>): number {
  const sloped = m.facets.filter((f) => f.orientation !== 'FLAT');
  if (!sloped.length) return m.facets[0]?.pitchDeg ?? 0;
  return sloped.reduce((a, f) => (f.areaSlopedM2 > a.areaSlopedM2 ? f : a)).pitchDeg;
}

/** Simplified demo rule: no solar on north-facing or flat surfaces, nor below the product's pitch. */
export const isSolarFacet = (f: RoofMeasurement['facets'][number], minPitchDeg: number) =>
  f.pitchDeg >= minPitchDeg && !NORTH.has(f.orientation) && f.orientation !== 'FLAT';

export interface SolarQuantities {
  /** Roof area the product can cover (pitch at least its minimum), sloped. */
  fitM2: number;
  /** Too flat for the product: needs a membrane (not included). */
  unfitM2: number;
  modules: number;
  moduleM2: number;
  kwp: number;
  kwh: number | null;
  /** Matching non-solar sheets in the same profile, with 8 % for cuts and overlaps. */
  sheetsM2: number;
  materialM2: number;
}

/**
 * Modules of the chosen size on the area the API's layout covers with panels (it keeps the edge and
 * obstacle distances); production scales with the layout's own estimate. An estimate, labelled so.
 */
export function solarQuantities(
  m: Measurement,
  layout: PanelLayout | null,
  product: CatalogProduct,
  variant: CatalogVariant,
): SolarQuantities {
  let fitM2 = 0;
  let unfitM2 = 0;
  for (const f of m.facets) {
    if (f.pitchDeg < product.minPitchDeg) unfitM2 += f.areaSlopedM2;
    else fitM2 += f.areaSlopedM2;
  }
  const moduleM2 = (variant.lengthMm / 1000) * (product.coverWidthMm / 1000);
  const usable = layout?.totals.usableAreaM2 ?? 0;
  const modules = moduleM2 > 0 ? Math.floor(usable / moduleM2) : 0;
  const kwp = (modules * variant.powerW) / 1000;
  const kwh = layout && layout.totals.kwp > 0 ? (layout.totals.annualKwh * kwp) / layout.totals.kwp : null;
  const sheetsM2 = Math.max(0, fitM2 - modules * moduleM2) * 1.08;
  return { fitM2, unfitM2, modules, moduleM2, kwp, kwh, sheetsM2, materialM2: modules * moduleM2 + sheetsM2 };
}

// ---------- area measuring ----------

/** Area of a polygon in 3D (Newell normal): the real, sloped area when the points lie on one plane. */
export function polygonArea(points: readonly Vec3[]): { areaM2: number; offPlaneM: number } {
  if (points.length < 3) return { areaM2: 0, offPlaneM: 0 };
  let nx = 0;
  let ny = 0;
  let nz = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!;
    nx += a[1] * b[2] - a[2] * b[1];
    ny += a[2] * b[0] - a[0] * b[2];
    nz += a[0] * b[1] - a[1] * b[0];
  });
  const len = Math.hypot(nx, ny, nz);
  if (len === 0) return { areaM2: 0, offPlaneM: 0 };
  const n: Vec3 = [nx / len, ny / len, nz / len];
  const c = points.reduce<[number, number, number]>(
    (a, p) => [a[0] + p[0] / points.length, a[1] + p[1] / points.length, a[2] + p[2] / points.length],
    [0, 0, 0],
  );
  const offPlaneM = Math.max(
    ...points.map((p) => Math.abs((p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1] + (p[2] - c[2]) * n[2])),
  );
  return { areaM2: len / 2, offPlaneM };
}

// ---------- gutters ----------

export const GUTTER_PARTS = [
  'sections',
  'brackets',
  'connectors',
  'endCaps',
  'outsideCorners',
  'insideCorners',
  'outlets',
  'downpipe',
  'elbows',
  'pipeBrackets',
  'shoes',
] as const;
export type GutterPart = (typeof GUTTER_PARTS)[number];
export const GUTTER_UNITS: Record<GutterPart, 'pcs' | 'm'> = {
  sections: 'pcs',
  brackets: 'pcs',
  connectors: 'pcs',
  endCaps: 'pcs',
  outsideCorners: 'pcs',
  insideCorners: 'pcs',
  outlets: 'pcs',
  downpipe: 'm',
  elbows: 'pcs',
  pipeBrackets: 'pcs',
  shoes: 'pcs',
};

export interface GutterOverrides {
  downpipes: number | null;
  pipeLengthM: number | null;
  qty: Partial<Record<GutterPart, number | null>>;
  price: Partial<Record<GutterPart, number | null>>;
  placement: 'ends' | 'even';
}

export interface GutterRow {
  part: GutterPart;
  auto: number;
  qty: number;
  price: number | null;
  total: number | null;
}

export interface GutterResult {
  eaveIds: string[];
  selected: number;
  lengthM: number;
  runs: number;
  autoDownpipes: number;
  downpipes: number;
  autoPipeLengthM: number;
  pipeLengthM: number;
  rows: GutterRow[];
  total: number | null;
  /** Downpipe positions for the 3D model: [lon, lat, eave height]. */
  downpipeSpots: [number, number, number][];
}

const SECTION_M = 3;
const BRACKET_EVERY_M = 0.6;
const PIPE_BRACKET_EVERY_M = 2;

/**
 * Quantities for the eaves that get a gutter. All eaves: the API's drainage numbers (runs, corners, end
 * caps, downpipes). Fewer: worked out from those eaves' geometry with the API's rule for downpipes.
 */
export function gutterCalc(
  m: Measurement,
  selectedIds: ReadonlySet<string>,
  o: GutterOverrides,
): GutterResult {
  const eaves = m.edges.filter((e) => e.type === 'eave');
  const sel = eaves.filter((e) => selectedIds.has(e.id));
  const project = measurementProjection(m as Parameters<typeof measurementProjection>[0]);
  const heightAt = heightLookup(m);
  const all = m.facets.flatMap((f) => outerRing(f.polygon).map(project));
  const C: XY = [
    all.reduce((a, p) => a + p[0], 0) / Math.max(1, all.length),
    all.reduce((a, p) => a + p[1], 0) / Math.max(1, all.length),
  ];
  const d = m.drainage;
  const everything = sel.length === eaves.length && eaves.length > 0;

  // ends and corners from the selected eaves' endpoints
  const key = (c: readonly number[]) => `${(c[0] ?? 0).toFixed(7)},${(c[1] ?? 0).toFixed(7)}`;
  const verts = new Map<string, { c: readonly number[]; list: { id: string; other: readonly number[] }[] }>();
  for (const e of sel) {
    const [a, b] = e.line.coordinates;
    if (!a || !b) continue;
    for (const [p, q] of [
      [a, b],
      [b, a],
    ] as const) {
      const k = key(p);
      if (!verts.has(k)) verts.set(k, { c: p, list: [] });
      verts.get(k)!.list.push({ id: e.id, other: q });
    }
  }
  const parent = new Map(sel.map((e) => [e.id, e.id]));
  const root = (id: string): string => (parent.get(id) === id ? id : root(parent.get(id)!));
  let endCaps = 0;
  let outer = 0;
  let inner = 0;
  const ends: (readonly number[])[] = [];
  const corners: (readonly number[])[] = [];
  for (const v of verts.values()) {
    if (v.list.length === 1) {
      endCaps++;
      ends.push(v.c);
      continue;
    }
    const [x, y] = v.list as [(typeof v.list)[number], (typeof v.list)[number]];
    parent.set(root(x.id), root(y.id));
    const P = project(v.c);
    const A = project(x.other);
    const B = project(y.other);
    const d1 = [A[0] - P[0], A[1] - P[1]];
    const d2 = [B[0] - P[0], B[1] - P[1]];
    const cos =
      (d1[0]! * d2[0]! + d1[1]! * d2[1]!) / (Math.hypot(d1[0]!, d1[1]!) * Math.hypot(d2[0]!, d2[1]!) || 1);
    if (cos < -0.985) continue; // straight joint within one run
    const mid: XY = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    if (Math.hypot(P[0] - C[0], P[1] - C[1]) > Math.hypot(mid[0] - C[0], mid[1] - C[1])) outer++;
    else inner++;
    corners.push(v.c);
  }
  const runLengths = new Map<string, number>();
  for (const e of sel) runLengths.set(root(e.id), (runLengths.get(root(e.id)) ?? 0) + e.lengthM);
  let runs = [...runLengths.values()];
  if (everything && d.gutterRuns.length) runs = d.gutterRuns.map((r) => r.lengthM);
  const lengthM = runs.reduce((a, b) => a + b, 0);
  const maxPerPipe = d.rules.maxGutterPerDownpipeM || 10;
  const autoDownpipes = everything
    ? d.downpipes
    : runs.reduce((a, l) => a + Math.max(1, Math.ceil(l / maxPerPipe)), 0);
  const downpipes = o.downpipes ?? autoDownpipes;
  const eaveHeight = (e: (typeof sel)[number]) =>
    e.line.coordinates.reduce((a, c) => a + heightAt(c, e.facetIds), 0) /
    Math.max(1, e.line.coordinates.length);
  const avgHeight = sel.length
    ? sel.reduce((a, e) => a + eaveHeight(e), 0) / sel.length
    : d.rules.defaultEaveHeightM;
  const autoPipeLengthM =
    everything && d.downpipes > 0
      ? Math.round((d.downpipeLengthM / d.downpipes) * 10) / 10
      : Math.round(avgHeight * 10) / 10;
  const pipeLengthM = o.pipeLengthM ?? autoPipeLengthM;

  const auto: Record<GutterPart, number> = {
    sections: runs.reduce((a, l) => a + Math.ceil(l / SECTION_M), 0),
    brackets: runs.reduce((a, l) => a + Math.ceil(l / BRACKET_EVERY_M) + 1, 0),
    connectors: runs.reduce((a, l) => a + Math.max(0, Math.ceil(l / SECTION_M) - 1), 0),
    endCaps: everything ? d.endCaps : endCaps,
    outsideCorners: everything ? d.outsideCorners : outer,
    insideCorners: everything ? d.insideCorners : inner,
    outlets: downpipes,
    downpipe: Math.round(downpipes * pipeLengthM * 10) / 10,
    elbows: downpipes * 2,
    pipeBrackets: downpipes * Math.max(1, Math.ceil(pipeLengthM / PIPE_BRACKET_EVERY_M)),
    shoes: downpipes,
  };
  const rows = GUTTER_PARTS.map((part) => {
    const qty = o.qty[part] ?? auto[part];
    const price = o.price[part] ?? null;
    return { part, auto: auto[part], qty, price, total: times(price, qty) };
  });

  // downpipes on the model: free gutter ends first, then corners, then the middle of long eaves
  const mids = [...sel]
    .sort((a, b) => b.lengthM - a.lengthM)
    .map((e) => {
      const a = e.line.coordinates[0] ?? [0, 0];
      const b = e.line.coordinates[1] ?? a;
      return [((a[0] ?? 0) + (b[0] ?? 0)) / 2, ((a[1] ?? 0) + (b[1] ?? 0)) / 2] as const;
    });
  const order = o.placement === 'ends' ? [...ends, ...corners, ...mids] : [...mids, ...ends, ...corners];
  const owner = (c: readonly number[]) =>
    sel.find((e) => e.line.coordinates.some((p) => key(p) === key(c))) ??
    sel.reduce(
      (best, e) => {
        const [a] = e.line.coordinates;
        const dist = a ? Math.hypot((a[0] ?? 0) - (c[0] ?? 0), (a[1] ?? 0) - (c[1] ?? 0)) : Infinity;
        return dist < best.d ? { e, d: dist } : best;
      },
      { e: sel[0]!, d: Infinity },
    ).e;
  const downpipeSpots = sel.length
    ? order.slice(0, downpipes).map((c): [number, number, number] => {
        const e = owner(c);
        return [c[0] ?? 0, c[1] ?? 0, e ? eaveHeight(e) : avgHeight];
      })
    : [];

  return {
    eaveIds: eaves.map((e) => e.id),
    selected: sel.length,
    lengthM,
    runs: runs.length,
    autoDownpipes,
    downpipes,
    autoPipeLengthM,
    pipeLengthM,
    rows,
    total: sumKnown(rows.map((r) => r.total)),
    downpipeSpots,
  };
}

// ---------- installation ----------

export interface InstallInput {
  mode: 'm2' | 'hour';
  rateM2: number | null;
  rateHour: number | null;
  hours: number | null;
  gutterPerM: number | null;
  downpipeEach: number | null;
  gutterFixed: number | null;
  removeOld: boolean;
  removePerM2: number | null;
  scaffolding: number | null;
  lifting: number | null;
  transport: number | null;
  customText: string;
  custom: number | null;
  solarOn: boolean;
  solarPerKwp: number | null;
  electrical: number | null;
}

export const INSTALL_DEFAULTS: InstallInput = {
  mode: 'm2',
  rateM2: null,
  rateHour: null,
  hours: null,
  gutterPerM: null,
  downpipeEach: null,
  gutterFixed: null,
  removeOld: true,
  removePerM2: null,
  scaffolding: null,
  lifting: null,
  transport: null,
  customText: '',
  custom: null,
  solarOn: true,
  solarPerKwp: null,
  electrical: null,
};

export interface InstallResult {
  autoHours: number;
  roofing: number | null;
  gutterLine: number | null;
  pipeLine: number | null;
  removal: number | null;
  solar: number | null;
  electrical: number | null;
  labour: number | null;
  extra: number | null;
}

/** Optional lines (fixed gutter amount, lifting, additional work) count as none when empty. */
export function installCalc(
  i: InstallInput,
  q: { fitM2: number; roofM2: number; kwp: number; solar: boolean },
  g: Pick<GutterResult, 'lengthM' | 'downpipes'>,
): InstallResult {
  const autoHours = Math.ceil(q.fitM2 / 3);
  const roofing = i.mode === 'm2' ? times(i.rateM2, q.fitM2) : times(i.rateHour, i.hours ?? autoHours);
  const gutterLine = times(i.gutterPerM, g.lengthM);
  const pipeLine = times(i.downpipeEach, g.downpipes);
  const removal = i.removeOld ? times(i.removePerM2, q.roofM2) : 0;
  const solarOn = q.solar && i.solarOn;
  const solar = solarOn ? times(i.solarPerKwp, q.kwp) : 0;
  const electrical = solarOn ? i.electrical : 0;
  return {
    autoHours,
    roofing,
    gutterLine,
    pipeLine,
    removal,
    solar,
    electrical,
    labour: sumKnown([roofing, gutterLine, pipeLine, i.gutterFixed ?? 0, solar]),
    extra: sumKnown([removal, i.scaffolding, i.lifting ?? 0, i.transport, i.custom ?? 0, electrical]),
  };
}

// ---------- quotation ----------

export interface QuoteInput {
  roofingMaterials: number | null;
  adjustment: number | null;
  vatPct: number;
}

/** Estonian VAT since 1 July 2025; editable in the quotation. */
export const DEFAULT_VAT_PCT = 24;

export function quoteCalc(qi: QuoteInput, gutterTotal: number | null, inst: InstallResult) {
  const known = sumKnown([qi.roofingMaterials, gutterTotal, inst.labour, inst.extra]);
  const subtotal = known == null ? null : known + (qi.adjustment ?? 0);
  const vat = subtotal == null ? null : (subtotal * qi.vatPct) / 100;
  return { subtotal, vat, total: subtotal == null || vat == null ? null : subtotal + vat };
}

/** Plain-text summary for the request's notes field (max 2000 characters). */
export function quoteNotes(lines: readonly (string | null | false | undefined)[], max = 2000): string {
  const text = lines.filter(Boolean).join('\n');
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

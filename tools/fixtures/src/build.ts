// fixtures:build — writes packages/contracts/fixtures/** using @roofit/roof-geometry (CC-2), so the mocks
// return exactly what the API will. Output is committed; CI checks it is up to date.
//   pnpm fixtures:build      (root)   ·   check: pnpm --filter @roofit/roof-geometry fixtures:check
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AddressSuggestion,
  FacadeAppearance,
  BuildingCandidate,
  LayoutParams,
  MeasurementStatus,
  PanelLayout,
  Product,
  RoofMeasurement,
  RoofRefinement,
  RoofRequestDetail,
  SalesStatus,
  StaffUser,
} from '@roofit/contracts';
import {
  DEFAULT_SETBACKS,
  ensureCounterClockwise,
  estimateOverhang,
  layoutPanels,
  measureRoof as measureOnly,
  ringToGeoJson,
  signedArea2,
  toWgs84,
  withOverhangs,
  type BuildingRegisterAreas,
  type RoofModel,
  type Vec2,
} from '@roofit/roof-geometry';

/**
 * Measured as the API does (CC-16): the eave overhang on each eave and rake edge, from the building
 * register when the house has a saved record (`tools/fixtures/data/<id>-register.json`), else typical.
 */
const measureRoof = (model: RoofModel, register: BuildingRegisterAreas | null = null) => {
  const m = measureOnly(model);
  return withOverhangs(m, estimateOverhang(m, Math.abs(signedArea2(model.footprint)) / 2, register));
};
import { fixtureUuid } from './ids';
import { allRoofs, loode3Karksi, PILLIROO9_FOOTPRINT, PILLIROO_EHR_FOOTPRINT, teksi27 } from './roofs';

const toolRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(toolRoot, '../..');
const out = resolve(repoRoot, 'packages/contracts/fixtures');

// Measured values get at most 3 decimals (roof-measurements.md §2). Array items (coordinates, vertex
// heights) keep effectively full precision: rounding them even to ~1 mm can flip knife-edge panel fits
// (e.g. pilliroo-11 F4), and fixtures:check rebuilds the model from these coordinates.
//
// They are still normalised to ARRAY_DECIMALS places, because the last 1-2 digits of a double are not
// reproducible across machines: the EPSG:3301 -> WGS84 inverse projection (proj4) answers e.g.
// 58.36546840856875 here and 58.36546840856874 on the CI runner, which made `fixtures:build` produce a
// diff with no code change and turned CI red. 1e-11 degrees is about 1 um - a thousand times finer than
// the ~1 mm that matters for panel fits, and far coarser than the ~1e-14 noise.
const ARRAY_DECIMALS = 11;
const replacer = (key: string, value: unknown) => {
  if (typeof value !== 'number' || Number.isInteger(value)) return value;
  return /^\d+$/.test(key) ? round(value, ARRAY_DECIMALS) : round(value, 3);
};
const write = (rel: string, data: unknown) => {
  const file = resolve(out, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, replacer, 2) + '\n');
};
const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
const area = (ring: Vec2[]) =>
  Math.abs(
    ring.reduce(
      (s, p, i) => s + p.x * ring[(i + 1) % ring.length]!.y - ring[(i + 1) % ring.length]!.x * p.y,
      0,
    ),
  ) / 2;
const inside = (p: Vec2, poly: Vec2[]) => {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) r = !r;
  }
  return r;
};
const lonLat = (p: Vec2) => {
  const [lng, lat] = toWgs84(p);
  return { lat: round(lat!, 7), lng: round(lng!, 7) };
};

rmSync(out, { recursive: true, force: true });

// ---------- Products (TODO(product-data): temporary values until Roofit confirms) ----------
const products: Product[] = [
  {
    id: 'roofit-nuclick-180',
    name: 'Roofit Solar NuClick 180 W (ajutine)',
    widthM: 0.471,
    lengthM: 2.051,
    powerWp: 180,
  },
  {
    id: 'roofit-nuclick-210',
    name: 'Roofit Solar NuClick 210 W (ajutine)',
    widthM: 0.471,
    lengthM: 2.351,
    powerWp: 210,
  },
];
write('products.json', products);

const staff: StaffUser[] = [
  { id: fixtureUuid('staff-admin'), email: 'admin@roofit.test', name: 'Testi Admin', role: 'admin' },
  { id: fixtureUuid('staff-sales'), email: 'myyk@roofit.test', name: 'Testi Müük', role: 'sales' },
];
write('staff.json', staff);

// ---------- Measurements + default layouts (roof-geometry) ----------
export const defaultParams = (productId: string): LayoutParams => ({
  productId,
  setbacks: { ...DEFAULT_SETBACKS },
  mounting: 'along_slope',
  includeFacetIds: null,
  minFacetAreaM2: 4,
});

const roofs = allRoofs(repoRoot);
const measurements = new Map<string, RoofMeasurement>();
const layouts = new Map<string, PanelLayout>();
const layoutFor = (roofId: string, model: RoofModel): PanelLayout => {
  const params = defaultParams(products[0]!.id);
  return {
    id: fixtureUuid(`layout-${roofId}`),
    createdAt: '2026-11-20T10:00:05.000Z',
    ...layoutPanels(model, products[0]!, params),
    params,
  };
};
for (const roof of roofs) {
  const m: RoofMeasurement = {
    id: fixtureUuid(`measurement-${roof.id}`),
    measuredAt: '2026-11-20T10:00:00.000Z',
    ...measureRoof(roof.model),
  };
  measurements.set(roof.id, m);
  write(`measurements/${roof.id}.json`, m);
  const layout = layoutFor(roof.id, roof.model);
  layouts.set(roof.id, layout);
  write(`layouts/${roof.id}.json`, layout);
}

// ---------- Addresses and building candidates ----------
const centroid = (pts: Vec2[]): Vec2 => ({
  x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
  y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
});
const candidate = (id: string, footprint: Vec2[], point: Vec2): BuildingCandidate => {
  const fp = ensureCounterClockwise(footprint);
  const isInside = inside(point, fp);
  return {
    id,
    footprint: ringToGeoJson(fp),
    areaM2: round(area(fp)),
    distanceM: isInside ? 0 : round(Math.min(...fp.map((p) => Math.hypot(p.x - point.x, p.y - point.y))), 1),
    containsAddressPoint: isInside,
  };
};
const rectAround = (c: Vec2, w: number, h: number): Vec2[] => [
  { x: c.x - w / 2, y: c.y - h / 2 },
  { x: c.x + w / 2, y: c.y - h / 2 },
  { x: c.x + w / 2, y: c.y + h / 2 },
  { x: c.x - w / 2, y: c.y + h / 2 },
];

const synthetic: { roofId: string; label: string }[] = [
  { roofId: 'gable-10x8-30', label: 'Tamme tn 5, Tartu linn, Tartu maakond' },
  { roofId: 'hip-12x8-25', label: 'Kase tn 12, Tartu linn, Tartu maakond' },
  { roofId: 'l-shape-valley', label: 'Vahtra tn 3, Tartu linn, Tartu maakond' },
  { roofId: 'flat-15x10', label: 'Lepa tn 20, Tartu linn, Tartu maakond' },
  { roofId: 'gable-chimney', label: 'Pärna tn 7, Tartu linn, Tartu maakond' },
];
const addresses: (AddressSuggestion & { roofId: string })[] = [];
const buildingsByAddress: { addressId: string; candidates: BuildingCandidate[] }[] = [];

synthetic.forEach(({ roofId, label }, i) => {
  const roof = roofs.find((r) => r.id === roofId)!;
  const point = centroid(roof.model.footprint);
  const id = `fixture-addr-${i + 1}`;
  addresses.push({ id, label, ...lonLat(point), roofId });
  buildingsByAddress.push({
    addressId: id,
    candidates: [
      candidate(`fixture-bld-${roofId}`, roof.model.footprint, point),
      candidate(`fixture-bld-${roofId}-shed`, rectAround({ x: point.x + 14, y: point.y - 9 }, 4, 3), point),
      ...(i === 0
        ? [
            candidate(
              `fixture-bld-${roofId}-neighbour`,
              rectAround({ x: point.x - 22, y: point.y + 4 }, 9, 7),
              point,
            ),
          ]
        : []),
    ].sort((a, b) => a.distanceM - b.distanceM),
  });
});

// Pilliroo tn 11 — real address point (In-ADS) and EHR footprints (building registry, as BE-3.3 will return).
{
  const point: Vec2 = { x: 533489.1, y: 6469581.43 };
  addresses.push({
    id: 'ads-3759881',
    label: 'Pilliroo tn 11, Tammiste küla, Tori vald, Pärnu maakond',
    ...lonLat(point),
    roofId: 'pilliroo-11',
  });
  buildingsByAddress.push({
    addressId: 'ads-3759881',
    candidates: [
      candidate('ehr-121388566', PILLIROO_EHR_FOOTPRINT, point),
      candidate('ehr-121413139', PILLIROO9_FOOTPRINT, point),
    ].sort((a, b) => a.distanceM - b.distanceM),
  });
}
// Extra suggestions without roof data (autocomplete only; requests go to needs_manual_review).
[
  'Tamme tn 5a, Tartu linn, Tartu maakond',
  'Tamme pst 10, Tallinn, Harju maakond',
  'Kase tn 1, Pärnu linn, Pärnu maakond',
  'Pilliroo tn 9, Tammiste küla, Tori vald, Pärnu maakond',
].forEach((label, i) => {
  addresses.push({
    id: `fixture-addr-x${i + 1}`,
    label,
    ...lonLat({ x: 659600 + i * 40, y: 6471300 }),
    roofId: '',
  });
});
write(
  'addresses.json',
  addresses.map(({ roofId: _r, ...a }) => a),
);
write('buildings.json', buildingsByAddress);
write(
  'address-roofs.json',
  Object.fromEntries(addresses.filter((a) => a.roofId).map((a) => [a.id, a.roofId])),
);

// ---------- Requests in every state ----------
const people = [
  ['Mari Maasikas', 'mari.maasikas@example.ee', '+372 5555 0101'],
  ['Jaan Tamm', 'jaan.tamm@example.ee', null],
  ['Liis Kask', 'liis.kask@example.ee', '+372 5555 0103'],
  ['Peeter Lepp', 'peeter.lepp@example.ee', null],
  ['Kati Saar', 'kati.saar@example.ee', '+372 5555 0105'],
  ['Andres Mänd', 'andres.mand@example.ee', null],
  ['Tiina Paju', 'tiina.paju@example.ee', '+372 5555 0107'],
  ['Märt Kuusk', 'mart.kuusk@example.ee', null],
  ['Eva Remmel', 'eva.remmel@example.ee', '+372 5555 0109'],
  ['Toomas Vaher', 'toomas.vaher@example.ee', null],
] as const;

interface RequestSpec {
  key: string;
  addressId: string;
  status: MeasurementStatus;
  sales: SalesStatus;
  roofId: string | null;
  error: RoofRequestDetail['measurementError'];
  day: number;
  notes?: string;
  internalNotes?: string;
}
const specs: RequestSpec[] = [
  {
    key: 'measured-pilliroo-11',
    addressId: 'ads-3759881',
    status: 'measured',
    sales: 'in_progress',
    roofId: 'pilliroo-11',
    error: null,
    day: 20,
    notes: 'Huvi päikesepaneelide vastu, katus on 2023. aastast.',
    internalNotes: 'Demo: päris LOD2 andmed.',
  },
  {
    key: 'measured-gable-10x8-30',
    addressId: 'fixture-addr-1',
    status: 'measured',
    sales: 'new',
    roofId: 'gable-10x8-30',
    error: null,
    day: 19,
  },
  {
    key: 'measured-hip-12x8-25',
    addressId: 'fixture-addr-2',
    status: 'measured',
    sales: 'quoted',
    roofId: 'hip-12x8-25',
    error: null,
    day: 18,
  },
  {
    key: 'measured-l-shape-valley',
    addressId: 'fixture-addr-3',
    status: 'measured',
    sales: 'new',
    roofId: 'l-shape-valley',
    error: null,
    day: 17,
  },
  {
    key: 'measured-flat-15x10',
    addressId: 'fixture-addr-4',
    status: 'measured',
    sales: 'closed',
    roofId: 'flat-15x10',
    error: null,
    day: 16,
  },
  {
    key: 'measured-gable-chimney',
    addressId: 'fixture-addr-5',
    status: 'measured',
    sales: 'in_progress',
    roofId: 'gable-chimney',
    error: null,
    day: 15,
  },
  {
    key: 'queued',
    addressId: 'fixture-addr-1',
    status: 'queued',
    sales: 'new',
    roofId: null,
    error: null,
    day: 21,
  },
  {
    key: 'measuring',
    addressId: 'fixture-addr-2',
    status: 'measuring',
    sales: 'new',
    roofId: null,
    error: null,
    day: 21,
  },
  {
    key: 'needs-manual-review',
    addressId: 'fixture-addr-x2',
    status: 'needs_manual_review',
    sales: 'new',
    roofId: null,
    error: { code: 'NO_ROOF_DATA', message: 'Hoone kohta puuduvad katuse 3D-andmed.' },
    day: 14,
  },
  {
    key: 'failed',
    addressId: 'fixture-addr-x3',
    status: 'failed',
    sales: 'new',
    roofId: null,
    error: { code: 'PROVIDER_ERROR', message: 'Andmeallikas ei vastanud pärast 3 katset.' },
    day: 13,
  },
];
const tokens: Record<string, string> = {};
specs.forEach((s, i) => {
  const [name, email, phone] = people[i % people.length]!;
  const a = addresses.find((x) => x.id === s.addressId)!;
  const id = fixtureUuid(`request-${s.key}`);
  const createdAt = `2026-11-${String(s.day).padStart(2, '0')}T09:${String(10 + i).padStart(2, '0')}:00.000Z`;
  const detail: RoofRequestDetail = {
    id,
    address: { id: a.id, label: a.label, lat: a.lat, lng: a.lng },
    buildingId:
      buildingsByAddress.find((b) => b.addressId === a.id)?.candidates.find((c) => c.containsAddressPoint)
        ?.id ?? null,
    contact: { name, email, phone },
    notes: s.notes ?? null,
    consent: { acceptedAt: createdAt, textVersion: 'privacy-2026-11' },
    measurementStatus: s.status,
    measurementError: s.error,
    salesStatus: s.sales,
    internalNotes: s.internalNotes ?? null,
    createdAt,
    updatedAt: createdAt,
    measurement: s.roofId ? measurements.get(s.roofId)! : null,
    layout: s.roofId ? layouts.get(s.roofId)! : null,
  };
  write(`requests/${s.key}.json`, detail);
  tokens[id] = `fixture-token-${s.key}`.padEnd(24, '0');
});
write('request-tokens.json', tokens);

// ---------- AI refinement (CC-6, AI-1, AI-1.1) ----------
// A completed AI-agent review of pilliroo-11 for the admin mock: the answer of the real agent
// (session sesn_01HCKRZemjneeY4a2yLEofR6, 21.11.2026, orthophoto + nDSM height map), copied as is.
// It found no obstacles: the dark area north-west of F4 is ground on the height map, and a tall tree
// to the east shades F3 and the east corner of F2. The layout impact is the current layout unchanged.
{
  const roof = roofs.find((r) => r.id === 'pilliroo-11')!;
  const layout = layouts.get(roof.id)!;
  const refinement: RoofRefinement = {
    id: fixtureUuid('refinement-pilliroo-11'),
    measurementId: measurements.get(roof.id)!.id,
    status: 'completed',
    createdAt: '2026-11-20T10:00:06.000Z',
    finishedAt: '2026-11-20T10:00:58.000Z',
    model: 'claude-opus-5-5',
    imagery: 'Maa- ja Ruumiamet, ortofoto (EESTIFOTO) ja kõrgusmudel (nDSM)',
    summary:
      'Mudel vastab fotole üldjoontes hästi, nähtavaid korstnaid ega muid takistusi tahkudel ei leitud. Lame osa F3 ja F2 idanurk on idas kasvava kõrge puu varjus. F4 loodeküljel olev tume ala sinise ristkülikuga on kõrgusmudeli järgi madal (maapind või madal juurdeehitus) – kontrollida kohapeal.',
    confidence: 0.55,
    obstacles: [],
    facetFindings: [
      {
        facetId: 'F3',
        kind: 'shaded',
        confidence: 0.6,
        evidence:
          'Lame osa F3 on fotol tume ja täpiline, idas kõrge puu (kõrgusmudelil 15–20 m) ja selle oksad varjutavad suure osa tahust.',
      },
      {
        facetId: 'F2',
        kind: 'shaded',
        confidence: 0.35,
        evidence:
          'F2 idanurgas on puuokste varjujooned; puu võra ulatub kõrgusmudelil tahu idaservani. Ülejäänud F2 on päikese käes.',
      },
      {
        facetId: 'F4',
        kind: 'other',
        confidence: 0.3,
        evidence:
          'F4 loodeserva taga on fotol hele pikk riba ja tume ala sinise ristkülikuga, kuid kõrgusmudelil on see enamasti alla 2 m (maapind/vari), seega katuseosana ei raporteeri. Kontrollida kohapeal, kas tegu on madala juurdeehitusega.',
      },
    ],
    layoutImpact: {
      panelCountBefore: layout.totals.panelCount,
      panelCountAfter: layout.totals.panelCount,
      kwpBefore: layout.totals.kwp,
      kwpAfter: layout.totals.kwp,
    },
    costUsd: 0.16,
    error: null,
  };
  write('refinements/pilliroo-11.json', [refinement]);
}

// ---------- CC-12: the facade reading of Pilliroo 11 (mocks' POST …/facade) ----------
// Hand-made: two of the walls in the oblique fixture, read from an oblique crop and the customer photo.
write('facades/pilliroo-11.json', {
  summary: 'Hele krohvitud maja tumehalli katusega; kagu- ja edelaseinal on näha aknad ja uks.',
  confidence: 0.62,
  note: 'Kaks seina neljast on mõõdetud fotode nurkade järgi, ülejäänud on hinnang.',
  wallColor: '#e6e1d6',
  roofColor: '#4a4d52',
  eaveOverhangM: 0.35,
  eaves: [],
  shelters: [],
  photoCount: 2,
  walls: [
    {
      id: 'SE-1',
      start: [24.57216758894, 58.36534062441],
      end: [24.57238348199, 58.36547209311],
      lengthM: 19.3,
      heightM: 3.76,
      facingDeg: 131,
      openings: [
        {
          kind: 'window',
          centerAlong: 0.2,
          width: 0.08,
          sill: 0.25,
          height: 0.35,
        },
        {
          kind: 'door',
          centerAlong: 0.45,
          width: 0.06,
          sill: 0,
          height: 0.6,
        },
        {
          kind: 'window',
          centerAlong: 0.75,
          width: 0.1,
          sill: 0.25,
          height: 0.35,
        },
      ],
      accuracy: 'measured',
      sources: ['oblique'],
    },
    {
      id: 'SW-4',
      start: [24.5719880002, 58.36542457252],
      end: [24.57216758894, 58.36534062441],
      lengthM: 14.1,
      heightM: 3.76,
      facingDeg: 222,
      openings: [
        {
          kind: 'window',
          centerAlong: 0.3,
          width: 0.12,
          sill: 0.25,
          height: 0.35,
        },
        {
          kind: 'window',
          centerAlong: 0.7,
          width: 0.12,
          sill: 0.25,
          height: 0.35,
        },
      ],
      accuracy: 'measured',
      sources: ['customer', 'oblique'],
    },
  ],
});

// ---------- Showcase houses: 3D models from the customer photos (web /demo/<id>, no API) ----------
// Not request roofs. A facade reading is a hand-checked JSON; wall ends snap to the measured corners and
// shelters get the edge key of their wall, so the 3D view finds every wall and canopy.
const photoFacade = (m: RoofMeasurement, file: string) => {
  const corners = m.facets.flatMap((f) => f.polygon.coordinates[0]!);
  const snap = (p: number[]): [number, number] => {
    const best = corners.reduce((a, b) =>
      Math.hypot(b[0]! - p[0]!, b[1]! - p[1]!) < Math.hypot(a[0]! - p[0]!, a[1]! - p[1]!) ? b : a,
    );
    return [best[0]!, best[1]!];
  };
  const key = (p: number[]) => `${p[0]!.toFixed(8)},${p[1]!.toFixed(8)}`;
  // eaves in the data file name their wall (`wallId`); the facade has the edge key of that wall
  const facade = JSON.parse(readFileSync(resolve(repoRoot, file), 'utf8')) as Omit<
    FacadeAppearance,
    'eaves'
  > & {
    eaves?: { wallId?: string; edgeKey?: string; overhangM: number }[];
  };
  const walls = facade.walls.map((w) => ({ ...w, start: snap(w.start), end: snap(w.end) }));
  const edgeOf = (id: string) => {
    const w = walls.find((x) => x.id === id)!;
    return [key(w.start), key(w.end)].sort().join('|');
  };
  return {
    ...facade,
    walls,
    eaves: (facade.eaves ?? []).map((e) => ({
      edgeKey: e.wallId ? edgeOf(e.wallId) : e.edgeKey!,
      overhangM: e.overhangM,
    })),
    shelters: (facade.shelters ?? []).map((s) => {
      const w = walls.find((x) => x.id === s.wallId)!;
      return { ...s, edgeKey: [key(w.start), key(w.end)].sort().join('|') };
    }),
  };
};
// Teksi tn 27 (ehr-120667867): roof rebuilt from the LOD2 walls (roofs.ts), facade = the API's showcase.
{
  const teksi = teksi27(repoRoot);
  const m: RoofMeasurement = {
    id: fixtureUuid('measurement-teksi-27'),
    measuredAt: '2026-11-24T10:00:00.000Z',
    ...measureRoof(teksi.model),
  };
  write('measurements/teksi-27.json', m);
  write('layouts/teksi-27.json', layoutFor(teksi.id, teksi.model));
  write('facades/teksi-27.json', photoFacade(m, 'apps/api/src/showcase/ehr-120667867.json'));
}
// Pilliroo tn 11: the LOD2 roof above (measurements/pilliroo-11.json) with the reading of seven customer
// photos. Separate from facades/pilliroo-11.json, which is the admin mocks' smaller CC-12 sample.
write(
  'facades/pilliroo-11-photos.json',
  photoFacade(measurements.get('pilliroo-11')!, 'tools/fixtures/data/pilliroo-11-photos.json'),
);

// Loode tn 3, Karksi-Nuia: LOD2 roof with the chimney, hatch and flue from the photos (roofs.ts) and the
// reading of nine customer photos and the oblique crops.
{
  const loode = loode3Karksi(repoRoot);
  const m: RoofMeasurement = {
    id: fixtureUuid('measurement-loode-3-karksi'),
    measuredAt: '2026-11-24T10:00:00.000Z',
    ...measureRoof(
      loode.model,
      JSON.parse(
        readFileSync(resolve(repoRoot, 'tools/fixtures/data/loode-3-karksi-register.json'), 'utf8'),
      ) as BuildingRegisterAreas,
    ),
  };
  write('measurements/loode-3-karksi.json', m);
  write('layouts/loode-3-karksi.json', layoutFor(loode.id, loode.model));
  // the facade from the elevation drawings; the photo-only reading stays as the benchmark's baseline
  write('facades/loode-3-karksi.json', photoFacade(m, 'tools/fixtures/data/loode-3-karksi-drawings.json'));
}

// ---------- CC-11: oblique aerial photos of Pilliroo 11 (roadmap A) ----------
// Hand-made for the admin view's mocks: two Fotoladu photos, the first with a house crop (the drawn
// sample photo, 640 × 480) whose roof outline starts 18 px right and 12 px up of the house, so the
// admin's clicks have something to correct. Wall lines are edges of the Pilliroo footprint.
write('oblique/pilliroo-11.json', {
  fetchedAt: '2026-11-21T10:30:00.000Z',
  attribution: 'Maa- ja Ruumiamet',
  licenceUrl: 'https://geoportaal.maaruum.ee/avaandmete-litsents',
  walls: [
    {
      id: 'SE-1',
      facingDeg: 131,
      line: {
        type: 'LineString',
        coordinates: [
          [24.57216758894, 58.36534062441],
          [24.57238348199, 58.36547209311],
        ],
      },
      photoIds: ['0b6f3e52-6a3c-4f0e-9a51-6c2d1e8f4a01'],
    },
    {
      id: 'SW-4',
      facingDeg: 222,
      line: {
        type: 'LineString',
        coordinates: [
          [24.5719880002, 58.36542457252],
          [24.57216758894, 58.36534062441],
        ],
      },
      photoIds: ['0b6f3e52-6a3c-4f0e-9a51-6c2d1e8f4a02'],
    },
  ],
  items: [
    {
      id: '0b6f3e52-6a3c-4f0e-9a51-6c2d1e8f4a01',
      sourceId: '8313227',
      takenOn: '2024-05-03',
      credit: 'Kaldaerofoto 2024-05-03, Maa- ja Ruumiamet',
      direction: 'k1',
      viewAzimuthDeg: 303,
      flightAltitudeM: 1250,
      walls: [
        {
          wallId: 'SE-1',
          rank: 0,
          viewAngleDeg: 8,
          warnings: [],
        },
      ],
      crop: {
        widthPx: 640,
        heightPx: 480,
      },
      pose: {
        source: 'corners',
        focalPx: 18900,
        edgeDistancePx: 4.6,
      },
      outline: {
        rings: [
          [
            [108, 248],
            [568, 248],
            [340, 108],
          ],
          [
            [340, 108],
            [568, 248],
            [578, 238],
            [350, 100],
          ],
        ],
        points: [
          {
            id: 'v1',
            x: 108,
            y: 248,
          },
          {
            id: 'v2',
            x: 568,
            y: 248,
          },
          {
            id: 'v3',
            x: 340,
            y: 108,
          },
          {
            id: 'v4',
            x: 578,
            y: 238,
          },
          {
            id: 'v5',
            x: 350,
            y: 100,
          },
        ],
      },
    },
    {
      id: '0b6f3e52-6a3c-4f0e-9a51-6c2d1e8f4a02',
      sourceId: '8315294',
      takenOn: '2024-05-03',
      credit: 'Kaldaerofoto 2024-05-03, Maa- ja Ruumiamet',
      direction: 'k1',
      viewAzimuthDeg: 54,
      flightAltitudeM: 1250,
      walls: [
        {
          wallId: 'SW-4',
          rank: 0,
          viewAngleDeg: 12,
          warnings: [],
        },
      ],
      crop: null,
      pose: null,
      outline: null,
    },
  ],
});

console.log(
  `fixtures:build (roof-geometry) — ${roofs.length} roofs, ${specs.length} requests, ${addresses.length} addresses`,
);
for (const roof of roofs) {
  const m = measurements.get(roof.id)!;
  const l = layouts.get(roof.id)!;
  console.log(
    `  ${roof.id.padEnd(15)} facets=${m.totals.facetCount} sloped=${m.totals.areaSlopedM2} eave=${m.building.eaveHeightM} ` +
      `gutter=${m.drainage.gutterLengthM} runs=${m.drainage.gutterRuns.length} pipes=${m.drainage.downpipes} ` +
      `pipeLen=${m.drainage.downpipeLengthM} panels=${l.totals.panelCount} kWh=${l.totals.annualKwh} warn=${m.warnings.map((w) => w.code).join(',')}`,
  );
}

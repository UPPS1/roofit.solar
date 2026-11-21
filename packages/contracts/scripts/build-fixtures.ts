// fixtures:build — writes packages/contracts/fixtures/** from the roof models (scripts/fixtures/roofs.ts).
// Output is committed. Run: pnpm --filter @roofit/contracts fixtures:build
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AddressSuggestion,
  BuildingCandidate,
  MeasurementStatus,
  Product,
  RoofMeasurement,
  RoofRequestDetail,
  SalesStatus,
  StaffUser,
} from '../src/generated/aliases';
import {
  defaultLayoutParams,
  dist2,
  layoutPanels,
  measureRoof,
  pointInPolygon,
  polygon,
  round,
  signedArea,
  toLonLat,
  type V2,
} from '../src/fixture-engine';
import { fixtureUuid } from '../src/fixture-engine/ids';
import { allRoofs, PILLIROO9_FOOTPRINT } from './fixtures/roofs';

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(pkgRoot, '../..');
const out = resolve(pkgRoot, 'fixtures');

const write = (rel: string, data: unknown) => {
  const file = resolve(out, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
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

// ---------- Staff ----------
const staff: StaffUser[] = [
  { id: fixtureUuid('staff-admin'), email: 'admin@roofit.test', name: 'Testi Admin', role: 'admin' },
  { id: fixtureUuid('staff-sales'), email: 'myyk@roofit.test', name: 'Testi Müük', role: 'sales' },
];
write('staff.json', staff);

// ---------- Measurements + default layouts ----------
const roofs = allRoofs(repoRoot);
const measurements = new Map<string, RoofMeasurement>();
for (const roof of roofs) {
  const m: RoofMeasurement = {
    id: fixtureUuid(`measurement-${roof.id}`),
    measuredAt: '2026-11-20T10:00:00.000Z',
    ...measureRoof(roof.model),
  };
  measurements.set(roof.id, m);
  write(`measurements/${roof.id}.json`, m);
  const layout = layoutPanels(m, products[0]!, defaultLayoutParams(products[0]!.id), {
    id: fixtureUuid(`layout-${roof.id}`),
    createdAt: '2026-11-20T10:00:05.000Z',
  });
  write(`layouts/${roof.id}.json`, layout);
}

// ---------- Addresses and building candidates ----------
const centroid = (pts: V2[]): V2 => [
  pts.reduce((s, p) => s + p[0], 0) / pts.length,
  pts.reduce((s, p) => s + p[1], 0) / pts.length,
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

const candidate = (id: string, footprint: V2[], point: V2): BuildingCandidate => {
  const fp = signedArea(footprint) < 0 ? [...footprint].reverse() : footprint;
  const inside = pointInPolygon(point, fp);
  const distance = inside ? 0 : Math.min(...fp.map((p) => dist2(p, point)));
  return {
    id,
    footprint: polygon(fp),
    areaM2: round(Math.abs(signedArea(fp))),
    distanceM: round(distance, 1),
    containsAddressPoint: inside,
  };
};
const rectAround = ([cx, cy]: V2, w: number, h: number): V2[] => [
  [cx - w / 2, cy - h / 2],
  [cx + w / 2, cy - h / 2],
  [cx + w / 2, cy + h / 2],
  [cx - w / 2, cy + h / 2],
];

synthetic.forEach(({ roofId, label }, i) => {
  const roof = roofs.find((r) => r.id === roofId)!;
  const point = centroid(roof.model.footprint);
  const [lng, lat] = toLonLat(point);
  const id = `fixture-addr-${i + 1}`;
  addresses.push({ id, label, lat, lng, roofId });
  buildingsByAddress.push({
    addressId: id,
    candidates: [
      candidate(`fixture-bld-${roofId}`, roof.model.footprint, point),
      candidate(`fixture-bld-${roofId}-shed`, rectAround([point[0] + 14, point[1] - 9], 4, 3), point),
      ...(i === 0
        ? [
            candidate(
              `fixture-bld-${roofId}-neighbour`,
              rectAround([point[0] - 22, point[1] + 4], 9, 7),
              point,
            ),
          ]
        : []),
    ].sort((a, b) => a.distanceM - b.distanceM),
  });
});

// Pilliroo tn 11 — real address point (In-ADS) and EHR footprints.
{
  const roof = roofs.find((r) => r.id === 'pilliroo-11')!;
  const point: V2 = [533489.1, 6469581.43];
  const [lng, lat] = toLonLat(point);
  addresses.push({
    id: 'ads-3759881',
    label: 'Pilliroo tn 11, Tammiste küla, Tori vald, Pärnu maakond',
    lat,
    lng,
    roofId: roof.id,
  });
  buildingsByAddress.push({
    addressId: 'ads-3759881',
    candidates: [
      candidate('ehr-121388566', roof.model.footprint, point),
      candidate('ehr-121413139', PILLIROO9_FOOTPRINT, point),
    ].sort((a, b) => a.distanceM - b.distanceM),
  });
}
// Extra suggestions without roof data (autocomplete only; requests go to needs_manual_review).
const extra = [
  'Tamme tn 5a, Tartu linn, Tartu maakond',
  'Tamme pst 10, Tallinn, Harju maakond',
  'Kase tn 1, Pärnu linn, Pärnu maakond',
  'Pilliroo tn 9, Tammiste küla, Tori vald, Pärnu maakond',
];
extra.forEach((label, i) => {
  const [lng, lat] = toLonLat([659000 + 600 + i * 40, 6471000 + 300]);
  addresses.push({ id: `fixture-addr-x${i + 1}`, label, lat, lng, roofId: '' });
});
write(
  'addresses.json',
  addresses.map(({ roofId: _r, ...a }) => a),
);
write('buildings.json', buildingsByAddress);
// Which roof fixture a new mock request measures, per address (MSW mocks only).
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
const addr = (id: string) => addresses.find((a) => a.id === id)!;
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
  const a = addr(s.addressId);
  const id = fixtureUuid(`request-${s.key}`);
  const createdAt = `2026-11-${String(s.day).padStart(2, '0')}T09:${String(10 + i).padStart(2, '0')}:00.000Z`;
  const measurement = s.roofId ? measurements.get(s.roofId)! : null;
  const layout = s.roofId
    ? layoutPanels(measurement!, products[0]!, defaultLayoutParams(products[0]!.id), {
        id: fixtureUuid(`layout-${s.roofId}`),
        createdAt: '2026-11-20T10:00:05.000Z',
      })
    : null;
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
    measurement,
    layout,
  };
  write(`requests/${s.key}.json`, detail);
  tokens[id] = `fixture-token-${s.key}`.padEnd(24, '0');
});
write('request-tokens.json', tokens);

console.log(
  `fixtures:build — ${roofs.length} roofs, ${specs.length} requests, ${addresses.length} addresses → fixtures/`,
);
for (const roof of roofs) {
  const m = measurements.get(roof.id)!;
  console.log(
    `  ${roof.id.padEnd(16)} facets=${m.totals.facetCount} plan=${m.totals.areaPlanM2} sloped=${m.totals.areaSlopedM2} ` +
      `edges=${JSON.stringify(m.totals.edgeLengthsM)} gutter=${m.drainage.gutterLengthM} runs=${m.drainage.gutterRuns.length} ` +
      `in=${m.drainage.insideCorners} out=${m.drainage.outsideCorners} caps=${m.drainage.endCaps} pipes=${m.drainage.downpipes}`,
  );
}

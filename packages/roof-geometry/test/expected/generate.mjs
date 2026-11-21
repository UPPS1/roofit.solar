#!/usr/bin/env node
// Writes the analytic expected values for the synthetic test roofs (roof-measurements.md §6) to
// test/expected/<id>.json. Uses closed-form formulas only — it does not import src/, so the
// tests compare the implementation against an independent derivation.
//
//   node packages/roof-geometry/test/expected/generate.mjs
//
// Conventions: EPSG:3301, x = east, y = north; origin (659000, 6473000); eave height 3 m above
// ground; azimuth = downslope direction, 0 = north, clockwise. Pitch p → rise per metre tan(p),
// sloped area = plan area / cos(p).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = dirname(fileURLToPath(import.meta.url));
const ORIGIN = { x: 659000, y: 6473000 };
const EAVE = 3;
const rad = (d) => (d * Math.PI) / 180;
const tan = (d) => Math.tan(rad(d));
const cos = (d) => Math.cos(rad(d));

/** Facet expectation from plan area and orientation — no geometry code involved. */
function facet(id, pitchDeg, azimuthDeg, orientation, areaPlanM2, description) {
  return {
    id,
    description,
    pitchDeg,
    azimuthDeg,
    orientation,
    areaPlanM2,
    areaSlopedM2: areaPlanM2 / cos(pitchDeg),
  };
}

function shape(id, description, pitchDeg, facets, extra = {}) {
  const areaPlanM2 = facets.reduce((s, f) => s + f.areaPlanM2, 0);
  const areaSlopedM2 = facets.reduce((s, f) => s + f.areaSlopedM2, 0);
  return {
    id,
    description,
    origin: ORIGIN,
    eaveHeightM: EAVE,
    pitchDeg,
    facetCount: facets.length,
    totals: { areaPlanM2, areaSlopedM2 },
    facets,
    ...extra,
  };
}

const shapes = [
  shape(
    'gable-10x8-30',
    'Viilkatus 10 × 8 m, hari pikiteljel (x), kalle 30°.',
    30,
    [
      facet('F1', 30, 180, 'S', 10 * 4, 'lõunatahk, ristkülik 10 × 4 m'),
      facet('F2', 30, 0, 'N', 10 * 4, 'põhjatahk, ristkülik 10 × 4 m'),
    ],
    {
      ridgeHeightM: EAVE + 4 * tan(30),
      derived: {
        ridgeM: 10,
        eaveM: 2 * 10,
        rakeEachM: 4 / cos(30),
        rakeCount: 4,
      },
    },
  ),
  shape(
    'hip-12x8-25',
    'Kelpkatus 12 × 8 m, kõik tahud 25°, hari y = 4, x = 4…8.',
    25,
    [
      facet('F1', 25, 180, 'S', ((12 + 4) / 2) * 4, 'lõunatahk, trapets (12 + 4) / 2 × 4'),
      facet('F2', 25, 90, 'E', (8 * 4) / 2, 'idatahk, kolmnurk 8 × 4 / 2'),
      facet('F3', 25, 0, 'N', ((12 + 4) / 2) * 4, 'põhjatahk, trapets'),
      facet('F4', 25, 270, 'W', (8 * 4) / 2, 'läänetahk, kolmnurk'),
    ],
    {
      ridgeHeightM: EAVE + 4 * tan(25),
      derived: {
        ridgeM: 12 - 8,
        eaveM: 2 * (12 + 8),
        hipPlanEachM: 4 * Math.SQRT2,
        hipEachM: Math.hypot(4 * Math.SQRT2, 4 * tan(25)),
        hipCount: 4,
      },
    },
  ),
  shape(
    'l-shape-valley',
    'L-kujuline viilkatus: põhitiib 10 × 8 m (x 0…10, y 0…8, hari x-teljel y = 4), külgtiib 6 × 8 m ' +
      '(x 2…10, y −6…0, idaseinaga ühel joonel, hari y-teljel x = 6). Kalle 35°, harjad samal kõrgusel.',
    35,
    [
      facet('F1', 35, 0, 'N', 10 * 4, 'põhitiiva põhjatahk, 10 × 4 m'),
      facet('F2', 35, 180, 'S', 16, 'põhitiiva lõunatahk, lääneosa: ∫₀⁴ (2 + y) dy = 16'),
      facet('F3', 35, 180, 'S', (4 * 4) / 2, 'põhitiiva lõunatahk, idaosa: kolmnurk 4 × 4 / 2'),
      facet('F4', 35, 270, 'W', 32, 'külgtiiva läänetahk: ∫₂⁶ (x + 4) dx = 32'),
      facet('F5', 35, 90, 'E', 32, 'külgtiiva idatahk: ∫₆¹⁰ (16 − x) dx = 32'),
    ],
    {
      ridgeHeightM: EAVE + 4 * tan(35),
      derived: {
        footprintM2: 10 * 8 + 6 * 8,
        valleyCount: 2,
        valleyPlanEachM: 4 * Math.SQRT2,
        valleyEachM: Math.hypot(4 * Math.SQRT2, 4 * tan(35)),
        insideGutterCorners: 1,
        note:
          'Neelud: sisenurgast (2, 0) harjani (6, 4) ja idaseina nurgast (10, 0) harjani (6, 4). ' +
          'Külgtiib jagab põhitiiva lõunatahu kaheks samatasandiliseks tahuks (F2, F3).',
      },
    },
  ),
  shape(
    'flat-15x10',
    'Lamekatus 15 × 10 m, kalle 2° lõunasse.',
    2,
    [facet('F1', 2, 180, 'FLAT', 15 * 10, 'üks tahk, kalle < 5° → FLAT')],
    { derived: { expectedWarning: 'FLAT_ROOF' } },
  ),
  shape(
    'gable-chimney',
    'gable-10x8-30 + korsten 0,6 × 0,6 m lõunatahul, keskpunkt (5, 2), kõrgus 1,2 m.',
    30,
    [
      facet('F1', 30, 180, 'S', 10 * 4, 'lõunatahk (korstnaga)'),
      facet('F2', 30, 0, 'N', 10 * 4, 'põhjatahk'),
    ],
    {
      derived: { obstacle: { id: 'O1', type: 'chimney', facetId: 'F1', planAreaM2: 0.36, clearanceM: 0.3 } },
    },
  ),
];

// ---------- Edges (BE-5.3) ----------
// One entry per Edge: type, facet ids (sorted) and 3D length. Rakes run from the eave (3 m) up
// to the ridge over a plan distance of half the span; sloped lengths use hypot(plan, rise).
const edge = (type, facetIds, lengthM) => ({ type, facetIds: [...facetIds].sort(), lengthM });

const EDGES = {
  'gable-10x8-30': (() => {
    const rake = Math.hypot(4, 4 * tan(30));
    return [
      edge('ridge', ['F1', 'F2'], 10),
      edge('eave', ['F1'], 10),
      edge('eave', ['F2'], 10),
      edge('rake', ['F1'], rake),
      edge('rake', ['F1'], rake),
      edge('rake', ['F2'], rake),
      edge('rake', ['F2'], rake),
    ];
  })(),
  'hip-12x8-25': (() => {
    const hip = Math.hypot(4 * Math.SQRT2, 4 * tan(25));
    return [
      edge('ridge', ['F1', 'F3'], 4),
      edge('hip', ['F1', 'F2'], hip),
      edge('hip', ['F2', 'F3'], hip),
      edge('hip', ['F3', 'F4'], hip),
      edge('hip', ['F4', 'F1'], hip),
      edge('eave', ['F1'], 12),
      edge('eave', ['F2'], 8),
      edge('eave', ['F3'], 12),
      edge('eave', ['F4'], 8),
    ];
  })(),
  'l-shape-valley': (() => {
    const rake = Math.hypot(4, 4 * tan(35));
    const valley = Math.hypot(4 * Math.SQRT2, 4 * tan(35));
    return [
      // main ridge is split by the side wing's ridge end at (6, 4)
      edge('ridge', ['F1', 'F2'], 6),
      edge('ridge', ['F1', 'F3'], 4),
      edge('ridge', ['F4', 'F5'], 10),
      edge('valley', ['F2', 'F4'], valley),
      edge('valley', ['F3', 'F5'], valley),
      edge('eave', ['F1'], 10),
      edge('eave', ['F2'], 2),
      edge('eave', ['F4'], 6),
      edge('eave', ['F5'], 6),
      edge('rake', ['F1'], rake),
      edge('rake', ['F1'], rake),
      edge('rake', ['F2'], rake),
      edge('rake', ['F3'], rake),
      edge('rake', ['F4'], rake),
      edge('rake', ['F5'], rake),
    ];
  })(),
  // FLAT facets: every outer edge is an eave (roof-measurements.md §3.2 rule 3)
  'flat-15x10': (() => {
    const side = Math.hypot(10, 10 * tan(2));
    return [
      edge('eave', ['F1'], 15),
      edge('eave', ['F1'], 15),
      edge('eave', ['F1'], side),
      edge('eave', ['F1'], side),
    ];
  })(),
};
EDGES['gable-chimney'] = EDGES['gable-10x8-30'];

// ---------- Drainage (BE-5.4, roof-measurements.md §3.3) ----------
// Rules: max 10 m of gutter per downpipe, downpipes per run = max(1, ceil(length / 10)),
// outlets = downpipes, 2 end caps per open run, downpipe length = downpipes × lowest eave
// height of the run (3 m in every synthetic roof).
const run = (lengthM, closedLoop, edgeCount) => ({
  lengthM,
  closedLoop,
  edgeCount,
  downpipes: Math.max(1, Math.ceil(lengthM / 10 - 1e-9)),
});
function drainage(runs, insideCorners, outsideCorners) {
  const downpipes = runs.reduce((s, r) => s + r.downpipes, 0);
  return {
    gutterLengthM: runs.reduce((s, r) => s + r.lengthM, 0),
    gutterRuns: runs,
    insideCorners,
    outsideCorners,
    endCaps: runs.filter((r) => !r.closedLoop).length * 2,
    outlets: downpipes,
    downpipes,
    downpipeLengthM: downpipes * EAVE,
    rules: { maxGutterPerDownpipeM: 10, defaultEaveHeightM: 3 },
  };
}
const DRAINAGE = {
  // two separate 10 m eaves (north and south)
  'gable-10x8-30': drainage([run(10, false, 1), run(10, false, 1)], 0, 0),
  // one closed 40 m loop around the building, 4 convex corners
  'hip-12x8-25': drainage([run(40, true, 4)], 0, 4),
  // runs: F2 + F4 around the inside corner (2 + 6 m), F5 east (6 m), F1 north (10 m)
  'l-shape-valley': drainage([run(8, false, 2), run(6, false, 1), run(10, false, 1)], 1, 0),
  // FLAT: all four outer edges are eaves → closed loop 2 × 15 + 2 × hypot(10, 10·tan 2°)
  'flat-15x10': drainage([run(30 + 2 * Math.hypot(10, 10 * tan(2)), true, 4)], 0, 4),
};
DRAINAGE['gable-chimney'] = DRAINAGE['gable-10x8-30'];

for (const s of shapes) {
  s.drainage = DRAINAGE[s.id];
}

for (const s of shapes) {
  s.edges = EDGES[s.id];
  s.edgeTotalsM = {};
  for (const e of s.edges) s.edgeTotalsM[e.type] = (s.edgeTotalsM[e.type] ?? 0) + e.lengthM;
}

for (const s of shapes) {
  writeFileSync(join(OUT, `${s.id}.json`), JSON.stringify(s, null, 2) + '\n');
}
console.log(`wrote ${shapes.length} files to ${OUT}`);

// BE-5.8: checks that the contract fixtures (packages/contracts/fixtures) agree with this package.
//
//   pnpm --filter @roofit/roof-geometry fixtures:check            # exit 1 on any difference
//   pnpm --filter @roofit/roof-geometry fixtures:check --report   # always exit 0
//
// Each measurement fixture is turned back into a RoofModel (facet polygons + vertexHeightsM,
// footprint, obstacles), measured with `measureRoof` and laid out with `layoutPanels` using the
// layout fixture's product and params. Differences are printed; fixtures are never modified
// (they belong to the Lead — report differences in docs/agents/contract-changes.md).
import { readFileSync, readdirSync } from 'node:fs';
import type { Edge, PanelLayout, Product, RoofMeasurement } from '@roofit/contracts';
import { layoutPanels, measureRoof, toLocal, type RoofModel, type Vec3 } from '../src/index';

const FIXTURES = new URL('../../contracts/fixtures/', import.meta.url);
const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, FIXTURES), 'utf8')) as T;

type Diff = { fixture: string; path: string; expected: unknown; actual: unknown };
const diffs: Diff[] = [];

const TOL = { lengthM: 0.02, areaM2: 0.05, areaRel: 0.001, angleDeg: 0.05, kwp: 0.001, kwhRel: 0.02 };

function num(
  fixture: string,
  path: string,
  expected: number | null,
  actual: number | null,
  abs: number,
  rel = 0,
) {
  if (expected === null || actual === null) {
    if (expected !== actual) diffs.push({ fixture, path, expected, actual });
    return;
  }
  if (Math.abs(expected - actual) > Math.max(abs, rel * Math.abs(expected))) {
    diffs.push({ fixture, path, expected, actual: Number(actual.toFixed(4)) });
  }
}
function eq(fixture: string, path: string, expected: unknown, actual: unknown) {
  if (JSON.stringify(expected) !== JSON.stringify(actual)) diffs.push({ fixture, path, expected, actual });
}
const angleDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** Rebuilds the RoofModel a measurement fixture describes. */
function modelFrom(m: RoofMeasurement): RoofModel {
  const ring = (coords: number[][], z: (i: number) => number): Vec3[] =>
    coords.slice(0, -1).map((p, i) => ({ ...toLocal(p), z: z(i) }));
  const heightsKnown = m.facets.every((f) => Array.isArray(f.vertexHeightsM));
  const codes = m.warnings.map((w) => w.code);
  return {
    facets: m.facets.map((f) => ({
      id: f.id,
      vertices: ring(f.polygon.coordinates[0]!, (i) => f.vertexHeightsM?.[i] ?? 0),
    })),
    obstacles: m.obstacles.map((o) => ({
      id: o.id,
      type: o.type,
      footprint: ring(o.polygon.coordinates[0]!, () => 0),
      heightM: o.heightM,
    })),
    footprint: ring(m.building.footprint.coordinates[0]!, () => 0),
    groundZ: 0,
    source: {
      provider: m.source.provider,
      quality: m.source.quality,
      capturedAt: m.source.capturedAt ?? null,
    },
    heightsKnown,
    obstaclesKnown: !codes.includes('OBSTACLES_UNKNOWN'),
    // adapter-level repairs cannot be seen from the result; take them from the fixture
    repaired: codes.includes('GEOMETRY_REPAIRED'),
  };
}

const edgeKey = (e: Pick<Edge, 'type' | 'facetIds'>) => `${e.type}:${[...e.facetIds].sort().join('+')}`;

function compareEdges(id: string, expected: Edge[], actual: Edge[]) {
  const left = [...actual];
  for (const e of expected) {
    const i = left.findIndex(
      (a) => edgeKey(a) === edgeKey(e) && Math.abs(a.lengthM - e.lengthM) <= TOL.lengthM,
    );
    if (i >= 0) left.splice(i, 1);
    else
      diffs.push({
        fixture: id,
        path: `edges[${edgeKey(e)}]`,
        expected: Number(e.lengthM.toFixed(3)),
        actual: 'missing',
      });
  }
  for (const a of left) {
    diffs.push({
      fixture: id,
      path: `edges[${edgeKey(a)}]`,
      expected: 'none',
      actual: Number(a.lengthM.toFixed(3)),
    });
  }
}

function checkMeasurement(id: string, fx: RoofMeasurement): RoofModel | null {
  let model: RoofModel;
  let ours: ReturnType<typeof measureRoof>;
  try {
    model = modelFrom(fx);
    ours = measureRoof(model);
  } catch (e) {
    diffs.push({
      fixture: id,
      path: 'measureRoof',
      expected: 'result',
      actual: `error: ${(e as Error).message}`,
    });
    return null;
  }
  eq(id, 'source', fx.source, ours.source);
  num(id, 'building.eaveHeightM', fx.building.eaveHeightM, ours.building.eaveHeightM, TOL.lengthM);
  num(id, 'building.ridgeHeightM', fx.building.ridgeHeightM, ours.building.ridgeHeightM, TOL.lengthM);
  eq(id, 'building.eaveHeightEstimated', fx.building.eaveHeightEstimated, ours.building.eaveHeightEstimated);

  eq(id, 'facets.length', fx.facets.length, ours.facets.length);
  for (const f of fx.facets) {
    const o = ours.facets.find((x) => x.id === f.id);
    if (!o) {
      diffs.push({ fixture: id, path: `facets[${f.id}]`, expected: 'facet', actual: 'missing' });
      continue;
    }
    num(id, `facets[${f.id}].pitchDeg`, f.pitchDeg, o.pitchDeg, TOL.angleDeg);
    if (angleDiff(f.azimuthDeg, o.azimuthDeg) > TOL.angleDeg && f.orientation !== 'FLAT') {
      diffs.push({
        fixture: id,
        path: `facets[${f.id}].azimuthDeg`,
        expected: f.azimuthDeg,
        actual: Number(o.azimuthDeg.toFixed(3)),
      });
    }
    eq(id, `facets[${f.id}].orientation`, f.orientation, o.orientation);
    num(id, `facets[${f.id}].areaPlanM2`, f.areaPlanM2, o.areaPlanM2, TOL.areaM2, TOL.areaRel);
    num(id, `facets[${f.id}].areaSlopedM2`, f.areaSlopedM2, o.areaSlopedM2, TOL.areaM2, TOL.areaRel);
  }

  compareEdges(id, fx.edges, ours.edges);
  for (const t of ['ridge', 'hip', 'valley', 'eave', 'rake', 'wall'] as const) {
    num(id, `totals.edgeLengthsM.${t}`, fx.totals.edgeLengthsM[t], ours.totals.edgeLengthsM[t], TOL.lengthM);
  }
  eq(id, 'totals.facetCount', fx.totals.facetCount, ours.totals.facetCount);
  num(id, 'totals.areaPlanM2', fx.totals.areaPlanM2, ours.totals.areaPlanM2, TOL.areaM2, TOL.areaRel);
  num(id, 'totals.areaSlopedM2', fx.totals.areaSlopedM2, ours.totals.areaSlopedM2, TOL.areaM2, TOL.areaRel);

  const d = fx.drainage;
  const od = ours.drainage;
  num(id, 'drainage.gutterLengthM', d.gutterLengthM, od.gutterLengthM, TOL.lengthM);
  const runs = (rs: typeof d.gutterRuns) =>
    rs.map((r) => `${r.lengthM.toFixed(1)}m${r.closedLoop ? ' closed' : ''} ×${r.downpipes}`).sort();
  eq(id, 'drainage.gutterRuns', runs(d.gutterRuns), runs(od.gutterRuns));
  for (const k of ['insideCorners', 'outsideCorners', 'endCaps', 'outlets', 'downpipes'] as const) {
    eq(id, `drainage.${k}`, d[k], od[k]);
  }
  num(id, 'drainage.downpipeLengthM', d.downpipeLengthM, od.downpipeLengthM, TOL.lengthM);
  eq(id, 'drainage.rules', d.rules, od.rules);

  const obs = (os: typeof fx.obstacles) => os.map((o) => `${o.id}:${o.type}:${o.facetId}`).sort();
  eq(id, 'obstacles', obs(fx.obstacles), obs(ours.obstacles));
  const warn = (ws: typeof fx.warnings) =>
    ws.map((w) => `${w.code}${w.facetId ? `@${w.facetId}` : ''}`).sort();
  eq(id, 'warnings', warn(fx.warnings), warn(ours.warnings));
  return model;
}

function checkLayout(id: string, model: RoofModel, fx: PanelLayout, products: Product[]) {
  const product = products.find((p) => p.id === fx.productId);
  if (!product) {
    diffs.push({
      fixture: id,
      path: 'layout.productId',
      expected: fx.productId,
      actual: 'not in products.json',
    });
    return;
  }
  let ours: ReturnType<typeof layoutPanels>;
  try {
    ours = layoutPanels(model, product, fx.params);
  } catch (e) {
    diffs.push({
      fixture: id,
      path: 'layoutPanels',
      expected: 'result',
      actual: `error: ${(e as Error).message}`,
    });
    return;
  }
  for (const f of fx.perFacet) {
    const o = ours.perFacet.find((x) => x.facetId === f.facetId);
    if (!o) {
      diffs.push({
        fixture: id,
        path: `layout.perFacet[${f.facetId}]`,
        expected: 'facet',
        actual: 'missing',
      });
      continue;
    }
    eq(id, `layout.perFacet[${f.facetId}].excludedReason`, f.excludedReason, o.excludedReason);
    eq(id, `layout.perFacet[${f.facetId}].panelCount`, f.panelCount, o.panelCount);
    num(id, `layout.perFacet[${f.facetId}].kwp`, f.kwp, o.kwp, TOL.kwp);
    num(id, `layout.perFacet[${f.facetId}].annualKwh`, f.annualKwh, o.annualKwh, 1, TOL.kwhRel);
  }
  eq(id, 'layout.totals.panelCount', fx.totals.panelCount, ours.totals.panelCount);
  num(id, 'layout.totals.kwp', fx.totals.kwp, ours.totals.kwp, TOL.kwp);
  num(
    id,
    'layout.totals.usableAreaM2',
    fx.totals.usableAreaM2,
    ours.totals.usableAreaM2,
    TOL.areaM2,
    TOL.areaRel,
  );
  num(id, 'layout.totals.annualKwh', fx.totals.annualKwh, ours.totals.annualKwh, 1, TOL.kwhRel);
  eq(id, 'layout.panels.length', fx.panels.length, ours.panels.length);
}

const products = read<Product[]>('products.json');
const ids = readdirSync(new URL('measurements/', FIXTURES))
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.replace(/\.json$/, ''))
  .sort();

for (const id of ids) {
  const model = checkMeasurement(id, read<RoofMeasurement>(`measurements/${id}.json`));
  let layout: PanelLayout | null = null;
  try {
    layout = read<PanelLayout>(`layouts/${id}.json`);
  } catch {
    // no layout fixture for this roof
  }
  if (model && layout) checkLayout(id, model, layout, products);
}

const byFixture = new Map<string, Diff[]>();
for (const d of diffs) byFixture.set(d.fixture, [...(byFixture.get(d.fixture) ?? []), d]);
console.log(`fixtures:check — ${ids.length} fixtures, ${diffs.length} differences\n`);
for (const id of ids) {
  const ds = byFixture.get(id) ?? [];
  console.log(`${ds.length ? '✗' : '✓'} ${id}${ds.length ? ` (${ds.length})` : ''}`);
  for (const d of ds) {
    console.log(
      `    ${d.path}: fixture ${JSON.stringify(d.expected)} · roof-geometry ${JSON.stringify(d.actual)}`,
    );
  }
}
if (diffs.length && !process.argv.includes('--report')) process.exitCode = 1;

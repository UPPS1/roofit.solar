// Records real PVGIS answers for the BE-6.2 tests (replayed by test/helpers/pvgis.ts, no network in tests).
//
//   NODE_USE_ENV_PROXY=1 npx tsx test/fixtures/pvgis/record.ts      (from apps/api)
//
// Scenario: Võru tn 70, Tartu (LOD2 test building, hip roof) with the default layout, plus a south
// and an east 30° roof at the same place for the sanity check against the §3.5 table.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { layoutPanels, lod2ToRoofModel, measureRoof, toWgs84 } from '@roofit/roof-geometry';
import { createPvgisEstimator } from '../../../src/providers/production/pvgis';
import { recordingsFile, scenarioVoru70, type Recording } from '../../helpers/pvgis';

const require = createRequire(import.meta.url);
const products = JSON.parse(
  readFileSync(require.resolve('@roofit/contracts/fixtures/products.json'), 'utf8'),
);

const recordings: Recording[] = [];
const recordingFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  const res = await fetch(url, init);
  const body = await res.json();
  recordings.push({ query: new URL(url).search, status: res.status, body });
  return new Response(JSON.stringify(body), {
    status: res.status,
    headers: { 'content-type': 'application/json' },
  });
};

const estimator = createPvgisEstimator({ fetch: recordingFetch, timeoutMs: 30_000 });
const s = scenarioVoru70(readFileSync, { layoutPanels, lod2ToRoofModel, measureRoof, toWgs84 }, products[0]);
const result = await estimator.estimate(s.input);
console.log(result.method, result.perFacetKwh);
for (const extra of s.extras) await estimator.estimate(extra);

writeFileSync(recordingsFile, JSON.stringify(recordings, null, 2) + '\n');
console.log(`recorded ${recordings.length} PVGIS answers → ${recordingsFile.pathname}`);

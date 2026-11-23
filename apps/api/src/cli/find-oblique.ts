// Roadmap A1 (ADR 0004): oblique aerial photos per wall.
//
//   pnpm --filter @roofit/api oblique:find <requestId> [--force] [--json]
//       finds the photos of a measured request, stores them in oblique_photos with the best previews
//   pnpm --filter @roofit/api oblique:find --measurement <file> [--model-year 2024] [--json]
//       dry run, stores nothing: <file> is a measurement JSON (facets, edges; e.g. a contract fixture),
//       a facade JSON (walls; e.g. src/showcase/ehr-120667867.json) or a LOD2 CityGML building
//       (e.g. test-data/raw/maaamet-lod2/*.gml)
//
// Needs OBLIQUE_PHOTOS=1 (the switch also stops this command). Fotoladu is asked at most once a second.
import { readFileSync } from 'node:fs';
import { lod2ToRoofModel, measureRoof } from '@roofit/roof-geometry';
import { ConfigError, loadConfig } from '../config';
import { createDb } from '../db';
import type { FacadeWall } from '../facade/types';
import { exteriorWalls, type EdgeLike, type FacetLike } from '../facade/walls';
import { findObliquePhotos, type ObliqueSummary } from '../oblique/find';
import { chooseForWalls, createFotoladuClient, obliqueCredit } from '../providers/oblique';
import { createLocalPhotoStorage } from '../storage/photo-storage';

try {
  process.loadEnvFile(new URL('../../../../.env', import.meta.url));
} catch {
  // no .env
}

const USAGE =
  'usage: pnpm --filter @roofit/api oblique:find <requestId> [--force] [--json]\n' +
  '       pnpm --filter @roofit/api oblique:find --measurement <measurement.json | facade.json | building.gml> [--model-year YYYY] [--json]';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const measurementFile = option('--measurement');
const requestId = args.find(
  (a, i) => !a.startsWith('-') && args[i - 1] !== '--measurement' && args[i - 1] !== '--model-year',
);
if (!measurementFile && !requestId) {
  console.error(USAGE);
  process.exit(2);
}

let config;
try {
  config = loadConfig();
} catch (err) {
  if (err instanceof ConfigError) {
    console.error(err.message);
    process.exit(1);
  }
  throw err;
}
if (config.oblique === null) {
  console.error('OBLIQUE_PHOTOS is off (ADR 0004). Set OBLIQUE_PHOTOS=1 in .env to use Fotoladu.');
  process.exit(1);
}
const client = createFotoladuClient({ baseUrl: config.oblique.baseUrl, userAgent: config.oblique.userAgent });

function print(summary: ObliqueSummary, credits: Map<string, string>): void {
  if (flag('--json')) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }
  const head = summary.cached
    ? `stored ${summary.fetchedAt.toISOString().slice(0, 10)}`
    : `${summary.listed} photos listed`;
  console.log(`${summary.requestId}: ${head}, ${summary.walls.length} walls with photos`);
  for (const wall of summary.walls) {
    const best = wall.candidates[0];
    const rest = wall.candidates.length - 1;
    console.log(
      `  ${wall.wallId.padEnd(6)} facing ${String(wall.facingDeg).padStart(3)}°  ` +
        (best
          ? `${best.sourceId} ${best.takenOn} ${best.viewAngleDeg}° ${best.footPx}px score ${best.score}` +
            `${best.warnings.length ? ` [${best.warnings.join(',')}]` : ''}${best.preview ? ' preview' : ''}` +
            (rest > 0 ? ` (+${rest})` : '')
          : 'no photo'),
    );
  }
  for (const crop of summary.crops) {
    console.log(
      `  house crop: ${crop.sourceId} ${crop.takenOn}, camera looks ${Math.round(crop.viewAzimuthDeg)}°`,
    );
  }
  const used = new Set(summary.walls.flatMap((w) => w.candidates.map((c) => c.sourceId)));
  const dates = [...new Set([...used].map((id) => credits.get(id)).filter(Boolean))].sort();
  if (dates.length > 0) console.log(`  ${dates.join('; ')}`);
}

if (measurementFile) {
  const text = readFileSync(measurementFile, 'utf8');
  const m = (
    measurementFile.toLowerCase().endsWith('.gml')
      ? measureRoof(lod2ToRoofModel(text, { asOf: new Date().toISOString().slice(0, 10) }))
      : JSON.parse(text)
  ) as { facets?: unknown; edges?: unknown; walls?: unknown };
  const walls = Array.isArray(m.walls)
    ? (m.walls as FacadeWall[])
    : exteriorWalls(
        (Array.isArray(m.facets) ? m.facets : []) as FacetLike[],
        (Array.isArray(m.edges) ? m.edges : []) as EdgeLike[],
      );
  if (walls.length === 0) {
    console.error(`${measurementFile}: no exterior walls`);
    process.exit(1);
  }
  const points = walls.flatMap((w) => [w.start, w.end]);
  const lon = points.reduce((s, p) => s + p[0], 0) / points.length;
  const lat = points.reduce((s, p) => s + p[1], 0) / points.length;
  const photos = await client.list(lon, lat);
  const modelYear = option('--model-year') ? Number(option('--model-year')) : null;
  const choices = chooseForWalls(walls, photos, { modelYear });
  const byId = new Map(photos.map((p) => [p.id, p]));
  const summary: ObliqueSummary = {
    requestId: measurementFile,
    cached: false,
    fetchedAt: new Date(),
    listed: photos.length,
    crops: [],
    walls: choices.map((c) => ({
      wallId: c.wallId,
      facingDeg: c.facingDeg,
      candidates: c.candidates.map((x) => ({
        sourceId: x.photoId,
        takenOn: byId.get(x.photoId)!.takenOn,
        score: x.score,
        viewAngleDeg: x.viewAngleDeg,
        footPx: x.footPx,
        warnings: x.warnings,
        preview: false,
      })),
    })),
  };
  print(summary, new Map(photos.map((p) => [p.id, obliqueCredit(p)])));
  const missing = choices.filter((c) => c.candidates.length === 0).map((c) => c.wallId);
  if (missing.length > 0) console.log(`  walls without a photo: ${missing.join(', ')}`);
} else {
  const db = createDb(config);
  try {
    const summary = await findObliquePhotos(
      {
        db,
        client,
        storage: createLocalPhotoStorage(config.photoStorageDir),
        retentionMonths: config.retentionMonths,
        log: { warn: (o, msg) => console.warn(msg, o) },
      },
      requestId!,
      { force: flag('--force') },
    );
    const rows = await db.obliquePhoto.findMany({ where: { requestId: requestId! } });
    print(summary, new Map(rows.map((r) => [r.sourceId, obliqueCredit(r)])));
  } finally {
    await db.$disconnect();
  }
}

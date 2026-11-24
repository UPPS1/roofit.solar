// Roadmap A1 (ADR 0004): oblique aerial photos per wall.
//
//   pnpm --filter @roofit/api oblique:find <requestId> [--force] [--json]
//       finds the photos of a measured request, stores them in oblique_photos with the best previews
//   pnpm --filter @roofit/api oblique:find --measurement <file> [--model-year 2024] [--json]
//       dry run, stores nothing: <file> is a measurement JSON (facets, edges; e.g. a contract fixture),
//       a facade JSON (walls; e.g. src/showcase/ehr-120667867.json) or a LOD2 CityGML building
//       (e.g. test-data/raw/maaamet-lod2/*.gml)
//   --overlay <dir>: also writes each house crop with the roof drawn on it (A2): yellow = the pose
//       from Fotoladu's ground corners, red = the pose kept (refined on the roof edges when it fits),
//       blue = an edge-refined pose that was not kept
//
// Needs OBLIQUE_PHOTOS=1 (the switch also stops this command). Fotoladu is asked at most once a second.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, parse } from 'node:path';
import { lod2ToRoofModel, measureRoof } from '@roofit/roof-geometry';
import { ConfigError, loadConfig } from '../config';
import { createDb } from '../db';
import type { FacadeWall } from '../facade/types';
import { exteriorWalls, type EdgeLike, type FacetLike } from '../facade/walls';
import {
  findObliquePhotos,
  photosToCrop,
  wallsPerPhoto,
  type ObliqueSummary,
  type StoredCrop,
} from '../oblique/find';
import { locateHouseCrop } from '../oblique/locate';
import { cameraKey, focalsByCamera, overlayPng, type StoredPose } from '../oblique/pose';
import {
  chooseForWalls,
  createFotoladuClient,
  obliqueCredit,
  photoGeometry,
  type GroundCorners,
  type ObliquePhoto,
  type PixelBox,
} from '../providers/oblique';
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
  (a, i) => !a.startsWith('-') && !['--measurement', '--model-year', '--overlay'].includes(args[i - 1] ?? ''),
);
const overlayDir = option('--overlay');
if (overlayDir) mkdirSync(overlayDir, { recursive: true });

function describePose(pose: StoredPose | null): string {
  if (!pose) return 'no pose';
  const cost =
    pose.edgeCostBefore !== undefined
      ? `, edge distance ${pose.edgeCostBefore} → ${pose.edgeCostAfter} px`
      : '';
  return `pose ${pose.source}${cost}${pose.shiftM !== undefined ? `, camera moved ${pose.shiftM} m` : ''}, focal ${Math.round(pose.focalPx)} px`;
}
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
  const lod2 = measurementFile.toLowerCase().endsWith('.gml')
    ? lod2ToRoofModel(text, { asOf: new Date().toISOString().slice(0, 10) })
    : null;
  const m = (lod2 ? measureRoof(lod2) : JSON.parse(text)) as {
    facets?: unknown;
    edges?: unknown;
    walls?: unknown;
  };
  // A2: the camera's height above the house's ground = flight height − ground height (EH2000)
  const groundZ = lod2?.groundZ ?? null;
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

  // A2: house crops and their pose, drawn for checking
  if (overlayDir) {
    const facets = (Array.isArray(m.facets) ? m.facets : []) as FacetLike[];
    if (facets.length === 0) {
      console.error('  --overlay needs roof facets (a measurement JSON or a GML)');
      process.exit(1);
    }
    const geometryOf = (id: string) => {
      const p = byId.get(id)!;
      return photoGeometry({ ...p, groundCorners: p.groundCorners! })!;
    };
    const ridge = (m as { building?: { ridgeHeightM?: number } }).building?.ridgeHeightM ?? 10;
    const name = parse(measurementFile).name;
    const focals = focalsByCamera(photos);
    for (const id of photosToCrop(wallsPerPhoto(choices), geometryOf)) {
      const photo = byId.get(id)! as ObliquePhoto & {
        groundCorners: NonNullable<ObliquePhoto['groundCorners']>;
      };
      // a crop already in the folder is used again (checking twice does not ask Fotoladu twice)
      const cached = join(overlayDir, `${name}-${id}.jpg`);
      const firstCrop = existsSync(cached)
        ? {
            jpeg: readFileSync(cached),
            ...(JSON.parse(readFileSync(`${cached}.json`, 'utf8')) as { box: PixelBox; scale: number }),
          }
        : undefined;
      const focalPx = focals.get(cameraKey(photo));
      const cameraHeightM = groundZ !== null ? photo.flightAltitudeM - groundZ : undefined;
      const located = await locateHouseCrop({
        client,
        photo,
        geometry: geometryOf(id),
        points,
        heightM: ridge,
        facets,
        focalPx,
        cameraHeightM,
        keepCandidate: true,
        firstCrop,
        onWideCrop: (wide) => writeFileSync(join(overlayDir, `${name}-${id}-wide.jpg`), wide.jpeg),
      });
      if (!located) continue;
      const { crop, pose } = located;
      if (!firstCrop) {
        writeFileSync(cached, located.first.jpeg);
        writeFileSync(
          `${cached}.json`,
          JSON.stringify({ box: located.first.box, scale: located.first.scale }),
        );
      }
      if (located.how === 'search') writeFileSync(join(overlayDir, `${name}-${id}-found.jpg`), crop.jpeg);
      const size = { widthPx: photo.widthPx, heightPx: photo.heightPx };
      const file = join(overlayDir, `${name}-${id}.png`);
      if (pose)
        writeFileSync(
          file,
          await overlayPng({
            crop,
            facets,
            corners: photo.groundCorners,
            ...size,
            pose,
            focalPx,
            cameraHeightM,
            candidate: pose.candidate,
          }),
        );
      console.log(
        `  crop ${id} ${photo.takenOn} looks ${Math.round(geometryOf(id).viewAzimuthDeg)}°: ` +
          `${located.how === 'corners' ? 'house where the corners put it' : located.how === 'search' ? `house found ${pose?.searchShiftPx ?? '?'} px off on a wide crop` : 'house not found'}` +
          ` (roof on green ${Math.round(located.greenShare * 100)}%)` +
          (located.search
            ? ` [search: edges ${located.search.edgeBefore.toFixed(2)} → ${located.search.edgeAfter.toFixed(2)}, runner-up ${located.search.edgeRunnerUp.toFixed(2)}, green ${Math.round(located.search.greenAfter * 100)}%]`
            : '') +
          `, ${describePose(pose)} → ${file}`,
      );
    }
  }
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
    if (overlayDir) {
      const storage = createLocalPhotoStorage(config.photoStorageDir);
      const request = await db.roofRequest.findUnique({
        where: { id: requestId! },
        include: { measurements: { orderBy: { measuredAt: 'desc' }, take: 1 } },
      });
      const facets = (request?.measurements[0]?.facets ?? []) as FacetLike[];
      for (const row of rows) {
        const crop = row.crop as StoredCrop | null;
        const pose = row.pose as StoredPose | null;
        if (!crop) continue;
        const jpeg = await storage.get(crop.storageKey);
        if (!jpeg || !pose) {
          console.log(`  crop ${row.sourceId}: ${describePose(pose)}`);
          continue;
        }
        const file = join(overlayDir, `${requestId}-${row.sourceId}.png`);
        writeFileSync(
          file,
          await overlayPng({
            crop: { jpeg, box: crop, scale: crop.scale },
            facets,
            corners: row.groundCorners as unknown as GroundCorners,
            widthPx: row.widthPx,
            heightPx: row.heightPx,
            pose,
          }),
        );
        console.log(`  crop ${row.sourceId} ${row.takenOn}: ${describePose(pose)} → ${file}`);
      }
    }
  } finally {
    await db.$disconnect();
  }
}

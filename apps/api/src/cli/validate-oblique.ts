// Roadmap A5: check the oblique photo chain on reference houses (ADR 0004, roadmap A "Valmis kui").
//
//   pnpm --filter @roofit/api oblique:validate --out <dir> [--truth <ground-truth.json>] [--read] [--count]
//       [--photos <house>=<dir>]… <house.gml | walls.json>…
//
// Per house (a LOD2 CityGML building, e.g. test-data/raw/maaamet-lod2/*.gml):
//   1. photos per wall (A1): every wall needs at least one;
//   2. house crops and camera poses (A2), and the walls whose corners land on a crop (A3);
//   3. with --read (needs ANTHROPIC_API_KEY, one Claude call per house): the facade read from the crops,
//      windows and doors per wall;
//   4. with --truth: windows per wall and wall area (minus openings) against hand counts / drawings;
//   5. with --count: the AI also counts windows and doors per wall without geometry, on the crops and the
//      customer photos (--photos), as a reference when there is no hand count (an AI checking an AI).
// A house is a LOD2 CityGML building, or a facade JSON with `walls` (e.g. src/showcase/ehr-120667867.json:
// no roof facets, so the pose stays on Fotoladu's corners).
// Writes <dir>/report.md, <dir>/report.json and an overlay per crop (roof: red, walls: blue). Crops
// already in <dir> are used again, so a second run asks Fotoladu only for the lists.
// Needs OBLIQUE_PHOTOS=1. Fotoladu is asked at most once a second.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, parse } from 'node:path';
import { lod2ToRoofModel, measureRoof, toLocal } from '@roofit/roof-geometry';
import sharp from 'sharp';
import { ConfigError, loadConfig } from '../config';
import { applyGuess, type FacadeGuess } from '../facade/apply';
import { countOpenings, parseCounts } from '../facade/count';
import { jpegSize, readFacade } from '../facade/read';
import type { FacadeWall } from '../facade/types';
import { exteriorWalls, type EdgeLike, type FacetLike } from '../facade/walls';
import { obliqueNote } from '../oblique/agent';
import { wallQuadsOnCrop } from '../oblique/facade';
import { photosToCrop, wallsPerPhoto, type StoredWall } from '../oblique/find';
import { cameraKey, focalsByCamera, overlayPng, poseForCrop, type StoredPose } from '../oblique/pose';
import {
  chooseForWalls,
  createFotoladuClient,
  fetchCrop,
  houseBox,
  photoGeometry,
  type PixelBox,
} from '../providers/oblique';

try {
  process.loadEnvFile(new URL('../../../../.env', import.meta.url));
} catch {
  // no .env
}

const USAGE =
  'usage: pnpm --filter @roofit/api oblique:validate --out <dir> [--truth <json>] [--read] [--count] [--photos <house>=<dir>]… <house.gml | walls.json>…';
const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const outDir = option('--out');
const truthFile = option('--truth');
const read = args.includes('--read');
const count = args.includes('--count');
const VALUE_FLAGS = ['--out', '--truth', '--photos', '--offline'];
/**
 * `--offline <dir>`: instead of calling Claude, use `<dir>/<house>-guess.json` (the reader's answer, same
 * JSON shape as the model's) and `<dir>/<house>-count.json` (a count). The rest of the chain — known
 * wall corners, rectification, merging — runs as usual. For testing without an API key.
 */
const offlineDir = option('--offline');
const houses = args.filter((a, i) => /\.(gml|json)$/i.test(a) && !VALUE_FLAGS.includes(args[i - 1] ?? ''));
/** Customer photos per house: `--photos <house>=<dir>` (house = file name without extension). */
const customerDirs = new Map(
  args.flatMap((a, i) => {
    if (args[i - 1] !== '--photos') return [];
    const at = a.indexOf('=');
    return at > 0 ? [[a.slice(0, at), a.slice(at + 1)] as const] : [];
  }),
);
if (!outDir || houses.length === 0) {
  console.error(USAGE);
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });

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
  console.error('OBLIQUE_PHOTOS is off (ADR 0004). Set OBLIQUE_PHOTOS=1 to use Fotoladu.');
  process.exit(1);
}
const apiKey = process.env.ANTHROPIC_API_KEY;
if ((read || count) && !apiKey && !offlineDir) {
  console.error('--read and --count need ANTHROPIC_API_KEY');
  process.exit(1);
}
const client = createFotoladuClient(config.oblique);

/** Hand counts and drawing areas, by house (file name without .gml) and wall id. */
type Truth = Record<string, { walls: Record<string, { windows?: number; doors?: number; areaM2?: number }> }>;
const truth: Truth = truthFile ? (JSON.parse(readFileSync(truthFile, 'utf8')) as Truth) : {};

type WallResult = {
  id: string;
  facingDeg: number;
  lengthM: number;
  heightM: number;
  photos: number;
  /** crops on which the wall's corners land, and whether one of them has a trusted pose */
  crops: string[];
  trusted: boolean;
  read?: { windows: number; doors: number; accuracy: string; netAreaM2: number };
  truth?: { windows?: number; doors?: number; areaM2?: number };
  count?: { seen: boolean; windows: number; doors: number; confidence: number };
};

type CropResult = {
  sourceId: string;
  takenOn: string;
  viewAzimuthDeg: number;
  pose: StoredPose['source'] | null;
  overlay: string;
};

type HouseResult = {
  house: string;
  listed: number;
  walls: WallResult[];
  crops: CropResult[];
  customerPhotos: number;
  readError?: string;
  countError?: string;
};

const netArea = (w: FacadeWall) =>
  w.lengthM *
  w.heightM *
  (1 - w.openings.filter((o) => !o.gable).reduce((s, o) => s + o.width * o.height, 0));

async function house(file: string): Promise<HouseResult> {
  const name = parse(file).name;
  const text = readFileSync(file, 'utf8');
  const model = file.toLowerCase().endsWith('.gml')
    ? lod2ToRoofModel(text, { asOf: new Date().toISOString().slice(0, 10) })
    : null;
  const m = model ? measureRoof(model) : null;
  const facets = (m?.facets ?? []) as unknown as FacetLike[];
  const walls: FacadeWall[] = m
    ? exteriorWalls(facets, m.edges as unknown as EdgeLike[])
    : ((JSON.parse(text) as { walls: FacadeWall[] }).walls ?? []).map((w) => ({ ...w, openings: [] }));
  const points = walls.flatMap((w) => [w.start, w.end]);
  // the pose's world frame starts at the house: from the facets, or the walls when there are none
  const local = points.map((p) => toLocal(p));
  const origin = {
    x: local.reduce((s, p) => s + p.x, 0) / local.length,
    y: local.reduce((s, p) => s + p.y, 0) / local.length,
  };
  const customer = customerDirs.get(name)
    ? readdirSync(customerDirs.get(name)!)
        .filter((f) => /\.jpe?g$/i.test(f))
        .sort()
        .map((f) => readFileSync(join(customerDirs.get(name)!, f)))
    : [];
  const lon = points.reduce((s, p) => s + p[0], 0) / points.length;
  const lat = points.reduce((s, p) => s + p[1], 0) / points.length;
  const photos = await client.list(lon, lat);
  const byId = new Map(photos.map((p) => [p.id, p]));
  const choices = chooseForWalls(walls, photos);
  const shown = wallsPerPhoto(choices);
  const geometryOf = (id: string) => {
    const p = byId.get(id)!;
    return photoGeometry({ ...p, groundCorners: p.groundCorners! })!;
  };
  const focals = focalsByCamera(photos);
  const ridge =
    (m?.building as { ridgeHeightM?: number } | undefined)?.ridgeHeightM ??
    Math.max(...walls.map((w) => w.heightM)) + 3;

  const crops: CropResult[] = [];
  const images: {
    jpeg: Buffer;
    note: string;
    quads: Record<string, import('../facade/rectify').WallQuad>;
    trust: boolean;
  }[] = [];
  const onCrops = new Map<string, { crops: string[]; trusted: boolean }>();
  for (const id of photosToCrop(shown, geometryOf)) {
    const photo = byId.get(id)!;
    const box = houseBox(photo, geometryOf(id), points, { heightM: ridge });
    if (!box) continue;
    const cached = join(outDir!, `${name}-${id}.jpg`);
    const crop = existsSync(cached)
      ? {
          jpeg: readFileSync(cached),
          ...(JSON.parse(readFileSync(`${cached}.json`, 'utf8')) as { box: PixelBox; scale: number }),
        }
      : await fetchCrop(client, photo, box);
    writeFileSync(cached, crop.jpeg);
    writeFileSync(`${cached}.json`, JSON.stringify({ box: crop.box, scale: crop.scale }));
    const size = { widthPx: photo.widthPx, heightPx: photo.heightPx };
    const opts = {
      focalPx: focals.get(cameraKey(photo)),
      cameraHeightM: model ? photo.flightAltitudeM - model.groundZ : undefined,
    };
    const pose = await poseForCrop({ corners: photo.groundCorners!, ...size, facets, crop, origin, ...opts });
    const overlay = join(outDir!, `${name}-${id}.png`);
    if (pose) {
      const stored = { ...crop.box, scale: crop.scale, storageKey: 'x' };
      const seen = new Set((shown.get(id) ?? []).map((w: StoredWall) => w.wallId));
      const quads = wallQuadsOnCrop(pose, stored, walls, seen);
      const trust = pose.source === 'admin' || pose.source === 'edges';
      for (const wallId of Object.keys(quads)) {
        const e = onCrops.get(wallId) ?? { crops: [], trusted: false };
        e.crops.push(id);
        e.trusted ||= trust;
        onCrops.set(wallId, e);
      }
      const roof = await overlayPng({ crop, facets, corners: photo.groundCorners!, ...size, pose, ...opts });
      const { width = 0, height = 0 } = await sharp(roof).metadata();
      const polys = Object.entries(quads)
        .map(
          ([wid, q]) =>
            `<polygon points="${[q.groundLeft, q.groundRight, q.eaveRight, q.eaveLeft].map((c) => `${c.x},${c.y}`).join(' ')}" fill="none" stroke="#2563eb" stroke-width="2"/><text x="${q.groundLeft.x}" y="${q.groundLeft.y + 14}" font-size="13" fill="#fff" stroke="#000" stroke-width="0.4">${wid}</text>`,
        )
        .join('');
      writeFileSync(
        overlay,
        await sharp(roof)
          .composite([
            {
              input: Buffer.from(
                `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${polys}</svg>`,
              ),
            },
          ])
          .png()
          .toBuffer(),
      );
      images.push({
        jpeg: crop.jpeg,
        note: `Maa- ja Ruumiamet oblique aerial photo, ${obliqueNote({ ...photo, groundCorners: photo.groundCorners!, viewAzimuthDeg: geometryOf(id).viewAzimuthDeg, crop: { scale: crop.scale }, walls: shown.get(id) ?? [] })}`,
        quads,
        trust,
      });
    }
    crops.push({
      sourceId: id,
      takenOn: photo.takenOn,
      viewAzimuthDeg: Math.round(geometryOf(id).viewAzimuthDeg),
      pose: pose?.source ?? null,
      overlay,
    });
  }

  const result: HouseResult = {
    house: name,
    listed: photos.length,
    crops,
    customerPhotos: customer.length,
    walls: walls.map((w) => ({
      id: w.id,
      facingDeg: w.facingDeg,
      lengthM: w.lengthM,
      heightM: w.heightM,
      photos: choices.find((c) => c.wallId === w.id)?.candidates.length ?? 0,
      crops: onCrops.get(w.id)?.crops ?? [],
      trusted: onCrops.get(w.id)?.trusted ?? false,
      ...(truth[name]?.walls[w.id] ? { truth: truth[name]!.walls[w.id] } : {}),
    })),
  };

  const offline = (kind: 'guess' | 'count') => {
    const f = offlineDir ? join(offlineDir, `${name}-${kind}.json`) : null;
    return f && existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as unknown) : null;
  };
  if (read && images.length + customer.length > 0) {
    try {
      const none = customer.map(() => undefined);
      const guess = offline('guess');
      const allImages = [...customer, ...images.map((i) => i.jpeg)];
      const facade = guess
        ? applyGuess(walls, guess as FacadeGuess, allImages.length, {
            imageSizes: await Promise.all(allImages.map((b) => jpegSize(b))),
            imageKinds: [...customer.map(() => 'customer' as const), ...images.map(() => 'oblique' as const)],
            knownQuads: [...none, ...images.map((i) => i.quads)],
            trustKnown: [...none, ...images.map((i) => i.trust)],
          })
        : await readFacade({
            apiKey: apiKey!,
            images: [...customer, ...images.map((i) => i.jpeg)],
            walls,
            imageKinds: [...customer.map(() => 'customer' as const), ...images.map(() => 'oblique' as const)],
            imageNotes: [...none, ...images.map((i) => i.note)],
            knownQuads: [...none, ...images.map((i) => i.quads)],
            trustKnown: [...none, ...images.map((i) => i.trust)],
          });
      writeFileSync(join(outDir!, `${name}-facade.json`), JSON.stringify(facade, null, 2));
      for (const fw of facade.walls) {
        const w = result.walls.find((x) => x.id === fw.id);
        if (!w) continue;
        w.read = {
          windows: fw.openings.filter((o) => o.kind === 'window').length,
          doors: fw.openings.filter((o) => o.kind === 'door').length,
          accuracy: fw.accuracy,
          netAreaM2: Math.round(netArea(fw) * 10) / 10,
        };
      }
    } catch (err) {
      result.readError = String(err);
    }
  }
  if (count && (images.length > 0 || customer.length > 0)) {
    try {
      const saved = offline('count');
      const counts = saved
        ? parseCounts(JSON.stringify({ walls: saved }), walls)
        : await countOpenings({
            apiKey: apiKey!,
            walls,
            images: [
              ...customer.map((jpeg) => ({ jpeg, note: "the customer's photo, taken from the ground" })),
              ...images.map((i) => ({ jpeg: i.jpeg, note: i.note })),
            ],
          });
      writeFileSync(join(outDir!, `${name}-count.json`), JSON.stringify(counts, null, 2));
      for (const c of counts) {
        const w = result.walls.find((x) => x.id === c.id);
        if (w) w.count = { seen: c.seen, windows: c.windows, doors: c.doors, confidence: c.confidence };
      }
    } catch (err) {
      result.countError = String(err);
    }
  }
  return result;
}

const results: HouseResult[] = [];
for (const file of houses) {
  console.log(`=== ${parse(file).name}`);
  results.push(await house(file));
}

// ---------- report ----------
const pct = (a: number, b: number) => (b === 0 ? '—' : `${Math.round((100 * a) / b)} %`);
const lines: string[] = [
  '# A5 — kaldaerofotode kontroll',
  '',
  `Käivitatud ${new Date().toISOString().slice(0, 16)}Z.`,
  '',
];
let wallsAll = 0;
let wallsWithPhoto = 0;
let wallsOnCrop = 0;
let truthWindows = 0;
let foundWindows = 0;
let areaChecked = 0;
let countWindows = 0;
let readVsCount = 0;
let readExtra = 0;
let areaWithin = 0;
for (const r of results) {
  const covered = r.walls.filter((w) => w.photos > 0).length;
  wallsAll += r.walls.length;
  wallsWithPhoto += covered;
  wallsOnCrop += r.walls.filter((w) => w.crops.length > 0).length;
  lines.push(
    `## ${r.house}`,
    '',
    `Fotoladu: ${r.listed} fotot. Seinu fotoga: ${covered}/${r.walls.length}.`,
    '',
  );
  lines.push('| Väljalõige | Kuupäev | Kaamera vaatab | Asend |', '|---|---|---|---|');
  for (const c of r.crops)
    lines.push(`| ${c.sourceId} | ${c.takenOn} | ${c.viewAzimuthDeg}° | ${c.pose ?? '—'} |`);
  lines.push(
    '',
    '| Sein | Suund | Pikkus × kõrgus | Fotosid | Nurgad väljalõikel | AI lugemine: aknad / uksed | AI loendus: aknad / uksed | Käsitsi: aknad / uksed | Pind (AI / joonis) |',
    '|---|---|---|---|---|---|---|---|---|',
  );
  for (const w of r.walls) {
    const readTxt = w.read ? `${w.read.windows} / ${w.read.doors} (${w.read.accuracy})` : '—';
    const truthTxt = w.truth?.windows !== undefined ? `${w.truth.windows} / ${w.truth.doors ?? '?'}` : '—';
    const countTxt = w.count
      ? w.count.seen
        ? `${w.count.windows} / ${w.count.doors} (${Math.round(w.count.confidence * 100)} %)`
        : 'ei näe'
      : '—';
    const area =
      w.read && w.truth?.areaM2 !== undefined
        ? `${w.read.netAreaM2} / ${w.truth.areaM2} m²`
        : w.read
          ? `${w.read.netAreaM2} m² / —`
          : '—';
    lines.push(
      `| ${w.id} | ${w.facingDeg}° | ${w.lengthM} × ${w.heightM} m | ${w.photos} | ${w.crops.length ? `${w.crops.length}${w.trusted ? ' (täpne asend)' : ''}` : '—'} | ${readTxt} | ${countTxt} | ${truthTxt} | ${area} |`,
    );
    if (w.truth?.windows !== undefined && w.read) {
      truthWindows += w.truth.windows;
      foundWindows += Math.min(w.read.windows, w.truth.windows);
    }
    // the AI's own count as the reference where there is no hand count (and it saw the wall)
    if (w.truth?.windows === undefined && w.count?.seen && w.read) {
      countWindows += w.count.windows;
      readVsCount += Math.min(w.read.windows, w.count.windows);
      readExtra += Math.max(0, w.read.windows - w.count.windows);
    }
    if (w.truth?.areaM2 !== undefined && w.read) {
      areaChecked += 1;
      if (Math.abs(w.read.netAreaM2 - w.truth.areaM2) <= 0.05 * w.truth.areaM2) areaWithin += 1;
    }
  }
  if (r.readError) lines.push('', `AI-lugemine ebaõnnestus: ${r.readError}`);
  if (r.countError) lines.push('', `AI loendus ebaõnnestus: ${r.countError}`);
  if (r.customerPhotos) lines.push('', `Kliendi fotosid: ${r.customerPhotos}.`);
  lines.push('');
}
lines.push(
  '## Valmis kui',
  '',
  `- Igal seinal vähemalt üks kaldaerofoto: ${wallsWithPhoto}/${wallsAll} seina (${pct(wallsWithPhoto, wallsAll)}).`,
  `- Seina nurgad mõnel väljalõikel: ${wallsOnCrop}/${wallsAll} seina (${pct(wallsOnCrop, wallsAll)}).`,
  `- Aknad klapivad käsitsi loendusega ≥ 90 %: ${truthWindows ? `${foundWindows}/${truthWindows} (${pct(foundWindows, truthWindows)})` : 'pole veel mõõdetud (vaja --read ja --truth)'}.`,
  `- Aknad klapivad AI loendusega (ilma käsitsi loenduseta seintel; AI kontrollib AI-d): ${countWindows ? `${readVsCount}/${countWindows} (${pct(readVsCount, countWindows)}), lisaks ${readExtra} akent, mida loendus ei näinud` : 'pole (vaja --read ja --count)'}.`,
  `- Seina pind (miinus avad) ±5 % joonisest: ${areaChecked ? `${areaWithin}/${areaChecked} seina` : 'pole veel mõõdetud (vaja --read ja joonise pindu --truth failis)'}.`,
  '',
);
writeFileSync(join(outDir, 'report.md'), lines.join('\n'));
writeFileSync(join(outDir, 'report.json'), JSON.stringify(results, null, 2));
console.log(lines.slice(-6).join('\n'));

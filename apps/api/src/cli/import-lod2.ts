// `pnpm --filter @roofit/api data:import-lod2 <file.gml|folder|glob|--demo>`
// Imports LOD2 CityGML into lod2_buildings (BE-6.1, ADR 0001).
//
// Files: municipality CityGML from https://geoportaal.maaruum.ee/eng/spatial-data/geo3d/download-3d-data-p837.html
// (hooned_lod2-<omavalitsus>-citygml.zip, unpacked), a folder of .gml files, a glob, or --demo
// (apps/api/test-data/raw/maaamet-lod2). Re-importing a file updates its buildings.
// Licence: Maa- ja Ruumiameti avaandmete litsents — credit "Ehitiste 3D-mudelid: Maa- ja Ruumiamet".
import {
  expandImportPaths,
  IMPORT_USAGE,
  isZipPath,
  missingImportTargets,
  zipImportMessage,
} from '../lod2/paths';
import { ConfigError, loadConfig } from '../config';
import { createDb } from '../db';
import { importLod2Files } from '../lod2/import';

try {
  process.loadEnvFile(new URL('../../../../.env', import.meta.url));
} catch {
  // no .env: use the environment as it is
}

const help = process.argv.slice(2).some((a) => a === '--help' || a === '-h');
const args = process.argv.slice(2).filter((a) => a !== '--help' && a !== '-h' && a !== '--');
if (help || args.length === 0) {
  console.error(IMPORT_USAGE);
  process.exit(help ? 0 : 2);
}

// pnpm --filter runs the script in apps/api; INIT_CWD is where the user typed the command
const cwd = process.env.INIT_CWD ?? process.cwd();
const missing = missingImportTargets(args, cwd);
if (missing.length) {
  console.error(`not found: ${missing.join(', ')}`);
  process.exit(2);
}

const files = expandImportPaths(args, cwd);
const zips = files.filter(isZipPath);
if (zips.length) {
  console.error(zipImportMessage(zips[0]!));
  process.exit(2);
}
if (files.length === 0) {
  console.error('no .gml/.xml files matched. Unzip municipality CityGML first, or pass --demo.');
  console.error(IMPORT_USAGE);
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

const db = createDb(config);
const started = Date.now();
try {
  const stats = await importLod2Files(db, files, { log: (m) => console.log(m) });
  console.log(
    `imported ${stats.imported} of ${stats.buildings} buildings from ${stats.files} file(s), ` +
      `skipped ${stats.skipped}, ${((Date.now() - started) / 1000).toFixed(1)} s`,
  );
  if (stats.imported === 0) {
    console.error(
      'nothing imported: GET /v1/buildings will stay empty. Check the CityGML and BUILDINGS=lod2.',
    );
    process.exit(1);
  }
  console.log(
    'Set GEOCODER=inads and BUILDINGS=lod2 in .env, then pnpm dev:api (frontend: NEXT_PUBLIC_API_MOCK=0).',
  );
} finally {
  await db.$disconnect();
}

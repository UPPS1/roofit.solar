// `pnpm --filter @roofit/api data:import-lod2 <file.gml> [...]` — imports LOD2 CityGML into lod2_buildings (BE-6.1).
//
// Files: municipality CityGML from https://geoportaal.maaruum.ee/eng/spatial-data/geo3d/download-3d-data-p837.html
// (hooned_lod2-<omavalitsus>-citygml.zip, unpacked), or single-building extracts such as
// apps/api/test-data/raw/maaamet-lod2/*.gml. Re-importing a file updates its buildings.
// Licence: Maa- ja Ruumiameti avaandmete litsents — credit "Ehitiste 3D-mudelid: Maa- ja Ruumiamet".
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ConfigError, loadConfig } from '../config';
import { createDb } from '../db';
import { importLod2Files } from '../lod2/import';

try {
  process.loadEnvFile(new URL('../../../../.env', import.meta.url));
} catch {
  // no .env: use the environment as it is
}

// pnpm passes paths relative to apps/api when run with --filter; INIT_CWD is where the user ran it
const base = process.env.INIT_CWD ?? process.cwd();
const files = process.argv.slice(2).map((f) => resolve(base, f));
if (files.length === 0) {
  console.error('usage: pnpm --filter @roofit/api data:import-lod2 <file.gml> [...]');
  process.exit(2);
}
const missing = files.filter((f) => !existsSync(f));
if (missing.length) {
  console.error(`not found: ${missing.join(', ')}`);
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
} finally {
  await db.$disconnect();
}

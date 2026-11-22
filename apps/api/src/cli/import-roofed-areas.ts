// `pnpm --filter @roofit/api data:import-roofed-areas <file.gml>`
// Imports katusealused_lod1 CityGML into roofed_areas. Search is by contour location, not the building ETAK id.
import { ConfigError, loadConfig } from '../config';
import { createDb } from '../db';
import { importRoofedAreaFiles } from '../roofed-areas/import';

try {
  process.loadEnvFile(new URL('../../../../.env', import.meta.url));
} catch {
  // no .env
}

const files = process.argv.slice(2).filter((a) => !a.startsWith('-'));
if (files.length === 0) {
  console.error('usage: pnpm --filter @roofit/api data:import-roofed-areas <katusealused.gml>');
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
const stats = await importRoofedAreaFiles(db, files, (m) => console.log(m));
console.log(`imported ${stats.imported}, skipped ${stats.skipped}`);
await db.$disconnect();

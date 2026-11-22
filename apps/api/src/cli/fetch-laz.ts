// `pnpm --filter @roofit/api data:fetch-laz <buildingId>`
// Downloads the building's ALS tile into %LOCALAPPDATA%\roofit-laz. Does not measure.
import { ConfigError, loadConfig } from '../config';
import { createDb } from '../db';
import { ensureLazTile } from '../lidar/fetch';

try {
  process.loadEnvFile(new URL('../../../../.env', import.meta.url));
} catch {
  // no .env
}

const buildingId = process.argv.slice(2).find((a) => !a.startsWith('-'));
if (!buildingId) {
  console.error('usage: pnpm --filter @roofit/api data:fetch-laz <buildingId>');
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
const row = await db.lod2Building.findUnique({ where: { id: buildingId } });
if (row === null) {
  console.error(`building ${buildingId} is not imported`);
  process.exit(1);
}
if (!row.alsYear) {
  console.error(`building ${buildingId} has no als year`);
  process.exit(1);
}
const path = await ensureLazTile(row.centerX, row.centerY, row.alsYear);
console.log(path);
await db.$disconnect();

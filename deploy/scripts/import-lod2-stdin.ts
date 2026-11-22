// Imports LOD2 CityGML read from stdin into lod2_buildings (INT-5.2, used by import-lod2-estonia.sh).
// The image copies this file to apps/api/.deploy/, so the imports resolve against apps/api.
//   unzip -p hooned_lod2-Tallinn-citygml.zip | tsx .deploy/import-lod2-stdin.ts hooned_lod2-Tallinn-citygml.zip
// Same parsing and upsert as `pnpm --filter @roofit/api data:import-lod2`, but streamed, so a whole
// municipality never has to be unpacked on the container disk.
import { loadConfig } from '../src/config';
import { createDb } from '../src/db';
import { splitBuildings } from '../src/lod2/import';
import { lod2Record, type Lod2BuildingRecord } from '../src/lod2/record';
import { createLod2Repo } from '../src/lod2/repo';

const source = process.argv[2];
if (!source) {
  console.error('usage: tsx import-lod2-stdin.ts <source name> < file.gml');
  process.exit(2);
}

const db = createDb(loadConfig());
const repo = createLod2Repo(db);
let batch: Lod2BuildingRecord[] = [];
let buildings = 0;
let imported = 0;
let skipped = 0;

const flush = async () => {
  if (batch.length === 0) return;
  await repo.upsertMany(batch);
  imported += batch.length;
  batch = [];
};

try {
  process.stdin.setEncoding('utf8');
  for await (const xml of splitBuildings(process.stdin as AsyncIterable<string>)) {
    buildings++;
    const record = lod2Record(xml, source);
    if (record === null) {
      skipped++;
      continue;
    }
    batch.push(record);
    if (batch.length >= 250) {
      await flush();
      if (imported % 10000 === 0) console.log(`${source}: ${imported} imported`);
    }
  }
  await flush();
  console.log(`${source}: ${buildings} buildings, ${imported} imported, ${skipped} skipped`);
} finally {
  await db.$disconnect();
}

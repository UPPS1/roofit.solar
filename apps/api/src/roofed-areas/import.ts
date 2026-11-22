// Streams a katusealused_lod1 CityGML file into roofed_areas.
import { createReadStream } from 'node:fs';
import { basename } from 'node:path';
import type { Db } from '../db';
import { parseRoofedArea, type RoofedAreaRecord } from './parse';
import { createRoofedAreaRepo } from './repo';

const START = /<([A-Za-z_][\w.-]*:)?GenericCityObject[\s>]/g;

export async function* splitRoofedAreas(chunks: AsyncIterable<string>): AsyncGenerator<string> {
  let buffer = '';
  for await (const chunk of chunks) {
    buffer += chunk;
    let pos = 0;
    for (;;) {
      START.lastIndex = pos;
      const start = START.exec(buffer);
      if (start === null) {
        pos = Math.max(pos, buffer.length - 256);
        break;
      }
      const close = `</${start[1] ?? ''}GenericCityObject>`;
      const end = buffer.indexOf(close, start.index);
      if (end === -1) {
        pos = start.index;
        break;
      }
      yield buffer.slice(start.index, end + close.length);
      pos = end + close.length;
    }
    buffer = buffer.slice(pos);
  }
}

export async function importRoofedAreaFiles(
  db: Db,
  files: string[],
  log: (message: string) => void = () => {},
): Promise<{ imported: number; skipped: number }> {
  const repo = createRoofedAreaRepo(db);
  let imported = 0;
  let skipped = 0;
  let batch: RoofedAreaRecord[] = [];
  const flush = async () => {
    if (batch.length === 0) return;
    await repo.upsertMany(batch);
    imported += batch.length;
    batch = [];
  };
  for (const file of files) {
    const source = basename(file);
    const stream = createReadStream(file, { encoding: 'utf8', highWaterMark: 1024 * 1024 });
    for await (const xml of splitRoofedAreas(stream as AsyncIterable<string>)) {
      const record = parseRoofedArea(xml, source);
      if (record === null) {
        skipped += 1;
        continue;
      }
      batch.push(record);
      if (batch.length >= 200) {
        await flush();
        log(`${source}: ${imported} roofed areas`);
      }
    }
    await flush();
    log(`${source}: ${imported} roofed areas imported, ${skipped} skipped`);
  }
  return { imported, skipped };
}

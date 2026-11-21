// LOD2 CityGML import (BE-6.1). Streams municipality files (hundreds of MB) building by building.
import { createReadStream } from 'node:fs';
import { basename } from 'node:path';
import type { Db } from '../db';
import { lod2Record, type Lod2BuildingRecord } from './record';
import { createLod2Repo } from './repo';

const START = /<([A-Za-z_][\w.-]*:)?Building[\s>]/g;

/**
 * Yields every complete `<…:Building>…</…:Building>` element from a stream of text chunks.
 * BuildingPart and BuildingInstallation do not match (the name must be followed by space or `>`),
 * and buildings are never nested in the Land Board files.
 */
export async function* splitBuildings(chunks: AsyncIterable<string>): AsyncGenerator<string> {
  let buffer = '';
  for await (const chunk of chunks) {
    buffer += chunk;
    let pos = 0;
    for (;;) {
      START.lastIndex = pos;
      const start = START.exec(buffer);
      if (start === null) {
        // no building starts here: keep only a tail that may hold a start tag split across chunks
        pos = Math.max(pos, buffer.length - 256);
        break;
      }
      const close = `</${start[1] ?? ''}Building>`;
      const end = buffer.indexOf(close, start.index);
      if (end === -1) {
        // unfinished building: keep it for the next chunk
        pos = start.index;
        break;
      }
      yield buffer.slice(start.index, end + close.length);
      pos = end + close.length;
    }
    buffer = buffer.slice(pos);
  }
}

export type ImportStats = { files: number; buildings: number; imported: number; skipped: number };

export type ImportOptions = {
  batchSize?: number;
  log?: (message: string) => void;
};

/** Imports CityGML files into lod2_buildings. Re-importing a file updates its rows (upsert by id). */
export async function importLod2Files(
  db: Db,
  files: string[],
  opts: ImportOptions = {},
): Promise<ImportStats> {
  const repo = createLod2Repo(db);
  const batchSize = opts.batchSize ?? 250;
  const stats: ImportStats = { files: 0, buildings: 0, imported: 0, skipped: 0 };
  let batch: Lod2BuildingRecord[] = [];
  const flush = async () => {
    if (batch.length === 0) return;
    await repo.upsertMany(batch);
    stats.imported += batch.length;
    batch = [];
  };

  for (const file of files) {
    const source = basename(file);
    const stream = createReadStream(file, { encoding: 'utf8', highWaterMark: 1024 * 1024 });
    for await (const xml of splitBuildings(stream as AsyncIterable<string>)) {
      stats.buildings++;
      const record = lod2Record(xml, source);
      if (record === null) {
        stats.skipped++;
        continue;
      }
      batch.push(record);
      if (batch.length >= batchSize) {
        await flush();
        opts.log?.(`${source}: ${stats.imported} buildings imported`);
      }
    }
    await flush();
    stats.files++;
    opts.log?.(`${source}: done`);
  }
  return stats;
}

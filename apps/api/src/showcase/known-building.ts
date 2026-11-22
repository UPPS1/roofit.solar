// One house whose photos and hand-checked facade stay with the building, so choosing it on the
// map shows that model. The JPEGs travel with the code, so a deployed server has them too.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FacadeAppearance } from '../facade/types';
import appearance from './ehr-120667867.json' with { type: 'json' };
import bundledPhotos from './photos.json' with { type: 'json' };

export const KNOWN_BUILDING_ID = 'ehr-120667867';

export type KnownPhoto = { id: string; widthPx: number; heightPx: number };

export function knownAppearance(buildingId: string | null | undefined): FacadeAppearance | null {
  if (buildingId !== KNOWN_BUILDING_ID) return null;
  return appearance as FacadeAppearance;
}

export function knownPhotos(buildingId: string | null | undefined): KnownPhoto[] {
  if (buildingId !== KNOWN_BUILDING_ID) return [];
  return bundledPhotos;
}

const here = dirname(fileURLToPath(import.meta.url));

function photoCandidates(id: string): string[] {
  return [
    join(here, 'photos', `${id}.jpg`),
    join(process.cwd(), 'src', 'showcase', 'photos', `${id}.jpg`),
    join(process.cwd(), 'apps', 'api', 'src', 'showcase', 'photos', `${id}.jpg`),
  ];
}

/** The JPEG shipped with this building, or null when the id is not one of its photos. */
export async function knownPhotoBytes(buildingId: string, id: string): Promise<Buffer | null> {
  if (!knownPhotos(buildingId).some((photo) => photo.id === id)) return null;
  for (const path of photoCandidates(id)) {
    try {
      return await readFile(path);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  }
  return null;
}

type SizedPhoto = {
  widthPx: number;
  heightPx: number;
  sizeBytes: number;
  createdAt: Date;
};

/** The same JPEG was stored on more than one request. Keep one copy, oldest first. */
export function uniqueHousePhotos<T extends SizedPhoto>(rows: readonly T[]): T[] {
  const seen = new Set<string>();
  const kept: T[] = [];
  const newestFirst = [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  for (const row of newestFirst) {
    const key = `${row.widthPx}x${row.heightPx}:${row.sizeBytes}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(row);
  }
  return kept.reverse();
}

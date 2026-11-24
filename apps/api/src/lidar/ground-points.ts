// CC-15: ground points (ALS class 2) around a building, for the plot's slope at each wall.
// Like the outside points: read from a cached LAZ tile, never downloaded here (`data:fetch-laz`).
import { execFile } from 'node:child_process';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lazCacheDir, lazFileName } from './tile';

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../spikes/roof-data/lidar_roof.py');

/** EPSG:3301 metres; z above the LOD2 ground (the building's lowest point). */
export type GroundPoint = { x: number; y: number; z: number };

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/** Cached ground points for one building, or null when its LAZ tile is not on disk. */
export async function loadGroundPoints(input: {
  buildingId: string;
  cityGml: string;
  eastM: number;
  northM: number;
  alsYear: string | null;
}): Promise<GroundPoint[] | null> {
  const cached = join(lazCacheDir(), 'ground', `${input.buildingId}.json`);
  if (!(await exists(cached))) {
    const name = lazFileName(input.eastM, input.northM, input.alsYear);
    if (!name) return null;
    const laz = join(lazCacheDir(), name);
    if (!(await exists(laz)) || !(await exists(SCRIPT))) return null;
    const gml = join(tmpdir(), `roofit-ground-${input.buildingId}.gml`);
    await writeFile(
      gml,
      `<?xml version="1.0" encoding="UTF-8"?>
<core:CityModel xmlns:gml="http://www.opengis.net/gml" xmlns:core="http://www.opengis.net/citygml/2.0" xmlns:bldg="http://www.opengis.net/citygml/building/2.0" xmlns:gen="http://www.opengis.net/citygml/generics/2.0" xmlns:xAL="urn:oasis:names:tc:ciq:xsdschema:xAL:2.0">
${input.cityGml}
</core:CityModel>
`,
      'utf8',
    );
    await mkdir(dirname(cached), { recursive: true });
    const ok = await new Promise<boolean>((done) =>
      execFile(
        'python',
        [SCRIPT, '--ground', gml, laz, cached, '--buffer', '5'],
        { windowsHide: true, timeout: 180_000, maxBuffer: 64 * 1024 * 1024 },
        (error) => done(error === null),
      ),
    );
    if (!ok) return null;
  }
  const parsed = JSON.parse(await readFile(cached, 'utf8')) as { points?: GroundPoint[] };
  return Array.isArray(parsed.points) ? parsed.points : [];
}

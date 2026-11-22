// Reads class 1/6 points outside a building from a cached LAZ tile.
// The tile is never downloaded here. `data:fetch-laz` fills the cache.
import { spawn } from 'node:child_process';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CompletionPoint } from '@roofit/roof-geometry';
import { lazCacheDir, lazFileName } from './tile';

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../spikes/roof-data/lidar_roof.py');

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function outsideJsonPath(buildingId: string): string {
  return join(lazCacheDir(), 'outside', `${buildingId}.json`);
}

type OutsideFile = { points?: CompletionPoint[] };

/** Cached outside points for one building, or null when the LAZ tile is not on disk. */
export async function loadOutsidePoints(input: {
  buildingId: string;
  cityGml: string;
  eastM: number;
  northM: number;
  alsYear: string | null;
}): Promise<CompletionPoint[] | null> {
  const cached = outsideJsonPath(input.buildingId);
  if (await exists(cached)) {
    const parsed = JSON.parse(await readFile(cached, 'utf8')) as OutsideFile;
    return Array.isArray(parsed.points) ? parsed.points : [];
  }
  const name = lazFileName(input.eastM, input.northM, input.alsYear);
  if (!name) return null;
  const laz = join(lazCacheDir(), name);
  if (!(await exists(laz)) || !(await exists(SCRIPT))) return null;

  const gml = join(tmpdir(), `roofit-${input.buildingId}.gml`);
  // The stored CityGML is one Building element. The prefixes are declared on the municipality file's root.
  const wrapped = `<?xml version="1.0" encoding="UTF-8"?>
<core:CityModel xmlns:gml="http://www.opengis.net/gml" xmlns:core="http://www.opengis.net/citygml/2.0" xmlns:bldg="http://www.opengis.net/citygml/building/2.0" xmlns:gen="http://www.opengis.net/citygml/generics/2.0" xmlns:xAL="urn:oasis:names:tc:ciq:xsdschema:xAL:2.0">
${input.cityGml}
</core:CityModel>
`;
  await writeFile(gml, wrapped, 'utf8');
  await mkdir(dirname(cached), { recursive: true });
  const ok = await runPython(gml, laz, cached);
  if (!ok) return null;
  const parsed = JSON.parse(await readFile(cached, 'utf8')) as OutsideFile;
  return Array.isArray(parsed.points) ? parsed.points : [];
}

function runPython(gml: string, laz: string, out: string): Promise<boolean> {
  return new Promise((resolvePromise) => {
    const child = spawn('python', [SCRIPT, '--outside', gml, laz, out, '--buffer', '6'], {
      windowsHide: true,
    });
    let err = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      err += chunk.toString();
    });
    const timer = setTimeout(() => {
      child.kill();
      resolvePromise(false);
    }, 180_000);
    child.on('error', () => {
      clearTimeout(timer);
      resolvePromise(false);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0 && err.trim()) console.error(err.trim().slice(-800));
      resolvePromise(code === 0);
    });
  });
}

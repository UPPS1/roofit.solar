// Download one ALS tile into %LOCALAPPDATA%\roofit-laz. Measure never calls this.
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { lazCacheDir, lazFileName, parseAlsYear } from './tile';

const ORIGIN = 'https://geoportaal.maaruum.ee';

function pageUrl(sheet: string, kind: string): string {
  return `${ORIGIN}/index.php?lang_id=2&plugin_act=otsing&page_id=664&kaardiruut=${sheet}&andmetyyp=${kind}`;
}

function directUrl(kind: string, file: string): string {
  return `${ORIGIN}/index.php?lang_id=2&plugin_act=otsing&page_id=664&andmetyyp=${kind}&dl=1&f=${encodeURIComponent(file)}`;
}

async function findDownloadUrl(file: string, flight: string): Promise<string | null> {
  const sheet = file.split('_')[0]!;
  const kinds = [`lidar_laz_${flight}`, 'lidar_laz_tava', 'lidar_laz_madal'];
  for (const kind of kinds) {
    const direct = directUrl(kind, file);
    const head = await fetch(direct, { method: 'HEAD' }).catch(() => null);
    const type = head?.headers.get('content-type') ?? '';
    if (head?.ok && !type.includes('text/html')) return direct;
    const html = await fetch(pageUrl(sheet, kind))
      .then((r) => (r.ok ? r.text() : ''))
      .catch(() => '');
    const decoded = html.replace(/&amp;/g, '&');
    const href = new RegExp(`href="([^"]*${file}[^"]*)"`, 'i').exec(decoded)?.[1];
    if (!href) continue;
    if (href.startsWith('http')) return href;
    return `${ORIGIN}/${href.replace(/^\//, '')}`;
  }
  return null;
}

/** Local path of the tile. Downloads it when the cache does not have it yet. */
export async function ensureLazTile(eastM: number, northM: number, alsYear: string): Promise<string> {
  const file = lazFileName(eastM, northM, alsYear);
  const flight = parseAlsYear(alsYear)?.flight;
  if (!file || !flight) throw new Error(`als year is not usable: ${alsYear}`);
  const dest = join(lazCacheDir(), file);
  await mkdir(lazCacheDir(), { recursive: true });
  try {
    const { size } = await import('node:fs/promises').then((fs) => fs.stat(dest));
    if (size > 10_000) return dest;
  } catch {
    // not cached
  }
  const url = await findDownloadUrl(file, flight);
  if (!url) throw new Error(`LAZ tile ${file} is not on the Land Board download page`);
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`download failed (${response.status}) for ${file}`);
  const type = response.headers.get('content-type') ?? '';
  if (type.includes('text/html')) throw new Error(`download of ${file} returned a web page, not a LAZ file`);
  await pipeline(
    Readable.fromWeb(response.body as import('stream/web').ReadableStream),
    createWriteStream(dest),
  );
  return dest;
}

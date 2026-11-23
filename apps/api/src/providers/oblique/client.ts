// Fotoladu over HTTP (ADR 0004 §1): server only, one request at a time, at least `minIntervalMs`
// between request starts, a User-Agent that names us.
//
// Images:
//   - `data/<folder>/hd/<image>.jpg`: a preview, ~1917×1280 for a 7952×5304 frame (~1 MB, CDN cached);
//   - full resolution is deep-zoom tiles `read_tiles.php?<image>/<z>/<col>_<row>.jpg`: 256 px,
//     4 px overlap, z 13 = full size for a 7952 px frame (checked 2026-11-23). A3 reads walls from
//     these; A1 stores the preview only.
import { parseFotoladuList } from './parse';
import { ObliqueError, type ObliquePhoto } from './types';

export const FOTOLADU_BASE_URL = 'https://fotoladu.maaruum.ee';
export const OBLIQUE_TIMEOUT_MS = 20_000;
/** A preview is ~1 MB; anything far bigger is not what we asked for. */
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export type ObliqueClient = {
  /** Every photo Fotoladu has at this point, newest first. */
  list(lon: number, lat: number): Promise<ObliquePhoto[]>;
  /** The preview JPEG of a photo from `list`. */
  preview(photo: Pick<ObliquePhoto, 'folder' | 'image'>): Promise<Buffer>;
  /**
   * One deep-zoom tile (256 px, 4 px overlap; level `fullLevel(photo)` is full resolution). A tile
   * outside the image comes back as a 1×1 JPEG.
   */
  tile(image: string, level: number, col: number, row: number): Promise<Buffer>;
};

export type ObliqueClientOptions = {
  baseUrl?: string;
  userAgent: string;
  minIntervalMs?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

const coord = (n: number, lo: number, hi: number) => {
  if (!Number.isFinite(n) || n < lo || n > hi) throw new RangeError(`coordinate ${n} outside Estonia`);
  return n.toFixed(5);
};

export function createFotoladuClient(options: ObliqueClientOptions): ObliqueClient {
  const baseUrl = (options.baseUrl ?? FOTOLADU_BASE_URL).replace(/\/+$/, '');
  const minInterval = options.minIntervalMs ?? 1000;
  const timeoutMs = options.timeoutMs ?? OBLIQUE_TIMEOUT_MS;
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  // one request at a time; each waits for the previous one and the interval
  let queue: Promise<unknown> = Promise.resolve();
  let lastStart = Number.NEGATIVE_INFINITY;

  function request(url: string, accept: RegExp): Promise<Response> {
    const run = async () => {
      const wait = lastStart + minInterval - now();
      if (wait > 0) await sleep(wait);
      lastStart = now();
      let res: Response;
      try {
        res = await doFetch(url, {
          headers: { 'User-Agent': options.userAgent, Accept: 'text/html,image/jpeg' },
          signal: AbortSignal.timeout(timeoutMs),
          redirect: 'error',
        });
      } catch (err) {
        throw new ObliqueError('OBLIQUE_UNAVAILABLE', `Fotoladu did not answer: ${String(err)}`);
      }
      if (!res.ok) throw new ObliqueError('OBLIQUE_UNAVAILABLE', `Fotoladu answered ${res.status}`);
      const type = res.headers.get('content-type') ?? '';
      if (!accept.test(type)) {
        // e.g. a sign-in or challenge page instead of the list (ADR 0004 §6)
        throw new ObliqueError('OBLIQUE_FORMAT_CHANGED', `Fotoladu answered ${type || 'no content type'}`);
      }
      return res;
    };
    const next = queue.then(run, run);
    queue = next.catch(() => undefined);
    return next;
  }

  return {
    async list(lon, lat) {
      const url = `${baseUrl}/etak.php?B=${coord(lat, 57, 60.5)}&L=${coord(lon, 20, 30)}`;
      const res = await request(url, /^text\/html/i);
      // the page is not UTF-8; everything we read from it is ASCII
      const html = Buffer.from(await res.arrayBuffer()).toString('latin1');
      return parseFotoladuList(html);
    },
    async preview(photo) {
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(photo.image) || !/^img\/[A-Za-z0-9_/-]+$/.test(photo.folder)) {
        throw new RangeError(`not a Fotoladu photo: ${photo.folder}/${photo.image}`);
      }
      const res = await request(`${baseUrl}/data/${photo.folder}/hd/${photo.image}.jpg`, /^image\/jpeg/i);
      const length = Number(res.headers.get('content-length') ?? 0);
      if (length > MAX_IMAGE_BYTES)
        throw new ObliqueError('OBLIQUE_FORMAT_CHANGED', `preview is ${length} bytes`);
      const data = Buffer.from(await res.arrayBuffer());
      if (data.length > MAX_IMAGE_BYTES || data[0] !== 0xff || data[1] !== 0xd8) {
        throw new ObliqueError('OBLIQUE_FORMAT_CHANGED', 'preview is not a JPEG');
      }
      return data;
    },
    async tile(image, level, col, row) {
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(image)) throw new RangeError(`not a Fotoladu photo: ${image}`);
      for (const n of [level, col, row]) {
        if (!Number.isInteger(n) || n < 0 || n > 10_000) throw new RangeError(`bad tile index ${n}`);
      }
      const res = await request(
        `${baseUrl}/read_tiles.php?${image}/${level}/${col}_${row}.jpg`,
        /^image\/jpeg/i,
      );
      const data = Buffer.from(await res.arrayBuffer());
      if (data.length > MAX_IMAGE_BYTES || data[0] !== 0xff || data[1] !== 0xd8) {
        throw new ObliqueError('OBLIQUE_FORMAT_CHANGED', 'tile is not a JPEG');
      }
      return data;
    },
  };
}

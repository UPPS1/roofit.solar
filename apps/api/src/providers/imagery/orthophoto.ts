// Aerial imagery for the AI roof refiner (AI-1).
//
// Maa- ja Ruumiamet orthophoto WMS (open data, attribution "Maa- ja Ruumiamet"):
// https://kaart.maaamet.ee/wms/fotokaart, layer EESTIFOTO. GetMap in EPSG:3301 gives an image of any
// size for any bounding box, north up, so a pixel maps linearly to L-EST97 metres (`PixelFrame`).
// WMS 1.3.0 uses the CRS axis order, which for EPSG:3301 is northing first: BBOX=minN,minE,maxN,maxE.
import type { Vec2 } from '@roofit/roof-geometry';

export const ORTHOPHOTO_TIMEOUT_MS = 15_000;
const DEFAULT_BASE_URL = 'https://kaart.maaamet.ee/wms/fotokaart';

/** Bounding box in EPSG:3301 metres (x = easting, y = northing). */
export type Bbox = { minX: number; minY: number; maxX: number; maxY: number };

/** A north-up image of `bbox`: pixel (0, 0) is the top-left corner, `mPerPx` metres per pixel. */
export type PixelFrame = { bbox: Bbox; widthPx: number; heightPx: number; mPerPx: number };

export type OrthophotoProvider = {
  name: string;
  /** Human-readable source for the admin view. */
  attribution: string;
  /** JPEG of `frame.bbox`, `frame.widthPx` × `frame.heightPx`. */
  fetch(frame: PixelFrame): Promise<Buffer>;
  /**
   * Height above ground of the same area (AI-1.1), PNG, transparent below 2 m. Tells a roof from dark
   * ground or shadow, and shows tall trees. Coloured in the classes of `HEIGHT_LEGEND`.
   */
  heights?(frame: PixelFrame): Promise<Buffer>;
};

/**
 * Colour classes of the Maa- ja Ruumiamet nDSM layer (GetLegendGraphic, 2026-11-21). 1 m pixels,
 * ground = 0, source data 2020–2023.
 */
export const HEIGHT_LEGEND =
  'transparent/none < 2 m (ground, low objects) · dark green 2–6 m · light green 6–9 m · yellow-green 9–11 m · ' +
  'yellow 11–13 m · pale yellow 13–15 m · light orange 15–17 m · orange 17–20 m · red-orange 20–28 m · red ≥ 28 m';

export class ImageryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageryError';
  }
}

/** EPSG:3301 point → pixel (fractional) in `frame`. */
export function toPixel(frame: PixelFrame, p: Vec2): { px: number; py: number } {
  return { px: (p.x - frame.bbox.minX) / frame.mPerPx, py: (frame.bbox.maxY - p.y) / frame.mPerPx };
}

/** Pixel in `frame` → EPSG:3301 point. */
export function fromPixel(frame: PixelFrame, px: number, py: number): Vec2 {
  return { x: frame.bbox.minX + px * frame.mPerPx, y: frame.bbox.maxY - py * frame.mPerPx };
}

/**
 * Square-pixel frame around `points` plus `marginM` on every side. The longer side gets at most
 * `maxPx` pixels, and a pixel is never smaller than `minMPerPx` (the orthophoto has no more detail
 * than that, a bigger image only costs tokens).
 */
export function frameAround(
  points: readonly Vec2[],
  opts: { marginM: number; maxPx: number; minMPerPx: number },
): PixelFrame {
  if (points.length === 0) throw new RangeError('frameAround needs at least one point');
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return frameForBbox(
    {
      minX: Math.min(...xs) - opts.marginM,
      minY: Math.min(...ys) - opts.marginM,
      maxX: Math.max(...xs) + opts.marginM,
      maxY: Math.max(...ys) + opts.marginM,
    },
    opts,
  );
}

/** Frame for a bbox: square pixels, the bbox grows to whole pixels around its centre. */
export function frameForBbox(bbox: Bbox, opts: { maxPx: number; minMPerPx: number }): PixelFrame {
  const w = bbox.maxX - bbox.minX;
  const h = bbox.maxY - bbox.minY;
  if (!(w > 0) || !(h > 0)) throw new RangeError('bbox must have a positive size');
  const mPerPx = Math.max(Math.max(w, h) / opts.maxPx, opts.minMPerPx);
  const widthPx = Math.ceil(w / mPerPx);
  const heightPx = Math.ceil(h / mPerPx);
  const cx = (bbox.minX + bbox.maxX) / 2;
  const cy = (bbox.minY + bbox.maxY) / 2;
  const halfW = (widthPx * mPerPx) / 2;
  const halfH = (heightPx * mPerPx) / 2;
  return {
    bbox: { minX: cx - halfW, minY: cy - halfH, maxX: cx + halfW, maxY: cy + halfH },
    widthPx,
    heightPx,
    mPerPx,
  };
}

/** WMS GetMap URL for `frame` (exported for tests). `nDSM` is the height layer (AI-1.1). */
export function getMapUrl(
  baseUrl: string,
  frame: PixelFrame,
  layer: 'EESTIFOTO' | 'nDSM' = 'EESTIFOTO',
): string {
  const { minX, minY, maxX, maxY } = frame.bbox;
  const url = new URL(baseUrl);
  const params: Record<string, string> = {
    SERVICE: 'WMS',
    VERSION: '1.3.0',
    REQUEST: 'GetMap',
    LAYERS: layer,
    STYLES: '',
    CRS: 'EPSG:3301',
    // EPSG:3301 axis order in WMS 1.3.0: northing, easting
    BBOX: [minY, minX, maxY, maxX].map((v) => v.toFixed(2)).join(','),
    WIDTH: String(frame.widthPx),
    HEIGHT: String(frame.heightPx),
    FORMAT: layer === 'EESTIFOTO' ? 'image/jpeg' : 'image/png',
  };
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
}

export function createMaaametOrthophoto(
  opts: { baseUrl?: string; fetch?: typeof globalThis.fetch; timeoutMs?: number } = {},
): OrthophotoProvider {
  const baseUrl = opts.baseUrl ?? DEFAULT_BASE_URL;
  const doFetch = opts.fetch ?? globalThis.fetch;
  const timeoutMs = opts.timeoutMs ?? ORTHOPHOTO_TIMEOUT_MS;

  const get = async (frame: PixelFrame, layer: 'EESTIFOTO' | 'nDSM'): Promise<Buffer> => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);
    try {
      const res = await doFetch(getMapUrl(baseUrl, frame, layer), { signal: controller.signal });
      const type = res.headers.get('content-type') ?? '';
      // a WMS error comes back as 200 with an XML service exception
      if (!res.ok || !type.startsWith('image/')) {
        throw new ImageryError(`${layer} WMS answered ${res.status} ${type || 'without content type'}`);
      }
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (err instanceof ImageryError) throw err;
      throw new ImageryError(
        controller.signal.aborted ? `${layer} WMS timed out after ${timeoutMs} ms` : String(err),
      );
    } finally {
      clearTimeout(timer);
    }
  };

  return {
    name: 'maaamet-eestifoto',
    attribution: 'Maa- ja Ruumiamet, ortofoto (EESTIFOTO) ja kõrgusmudel (nDSM)',
    fetch: (frame) => get(frame, 'EESTIFOTO'),
    heights: (frame) => get(frame, 'nDSM'),
  };
}

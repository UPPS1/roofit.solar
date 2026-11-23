// A sharp crop of the house from an oblique photo (AI-1.2, roadmap A).
//
// The preview is ~4× smaller than the frame; at full resolution a pixel is 3–5 cm on the ground,
// enough to see chimneys, roof windows and solar panels. Full resolution only comes as deep-zoom
// tiles, so the crop is stitched from the tiles that cover the house.
//
// Where the house is comes from the ground homography, which can be a few metres off (and puts
// everything above the ground too low in the image), so the box is generous: a side margin all
// round and the building's height plus a margin above the foot.
import sharp, { type OverlayOptions } from 'sharp';
import type { ObliqueClient } from './client';
import type { PhotoGeometry } from './geometry';
import type { LonLat, ObliquePhoto } from './types';

export const TILE = 256;
const OVERLAP = 4;
/** Longest side of the crop we send on; a bigger box is read from a coarser level. */
export const CROP_MAX_PX = 1200;
/** Tiles per crop at most: at one request a second a crop costs this many seconds. */
export const CROP_MAX_TILES = 16;

export type PixelBox = { x: number; y: number; width: number; height: number };

/** Deep-zoom level of the full-resolution image. */
export const fullLevel = (photo: Pick<ObliquePhoto, 'widthPx' | 'heightPx'>) =>
  Math.ceil(Math.log2(Math.max(photo.widthPx, photo.heightPx)));

/**
 * Box around the house in full-resolution pixels: the projected wall feet, `marginM` on every
 * side and `heightM + marginM` above. Null when the house is not in the frame.
 */
export function houseBox(
  photo: Pick<ObliquePhoto, 'widthPx' | 'heightPx'>,
  geometry: PhotoGeometry,
  points: readonly LonLat[],
  opts: { heightM: number; marginM?: number },
): PixelBox | null {
  const marginM = opts.marginM ?? 6;
  const feet = points.map((p) => geometry.toImage(p));
  if (feet.length === 0 || feet.some((p) => p === null)) return null;
  const px = feet as { x: number; y: number }[];
  // pixels per metre at the house: 1 m east and 1 m north from its middle
  const lon = points.reduce((s, p) => s + p[0], 0) / points.length;
  const lat = points.reduce((s, p) => s + p[1], 0) / points.length;
  const mLon = 111_320 * Math.cos((lat * Math.PI) / 180);
  const c = geometry.toImage([lon, lat]);
  const e = geometry.toImage([lon + 1 / mLon, lat]);
  const n = geometry.toImage([lon, lat + 1 / 111_320]);
  if (!c || !e || !n) return null;
  const perM = (Math.hypot(e.x - c.x, e.y - c.y) + Math.hypot(n.x - c.x, n.y - c.y)) / 2;
  const side = marginM * perM;
  const up = (opts.heightM + marginM) * perM;
  const x0 = Math.max(0, Math.floor(Math.min(...px.map((p) => p.x)) - side));
  const x1 = Math.min(photo.widthPx, Math.ceil(Math.max(...px.map((p) => p.x)) + side));
  const y0 = Math.max(0, Math.floor(Math.min(...px.map((p) => p.y)) - up));
  const y1 = Math.min(photo.heightPx, Math.ceil(Math.max(...px.map((p) => p.y)) + side));
  if (x1 - x0 < 16 || y1 - y0 < 16) return null;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

type Plan = { level: number; factor: number; cols: [number, number]; rows: [number, number] };

/** The coarsest-necessary level: the crop fits CROP_MAX_PX and CROP_MAX_TILES. */
export function tilePlan(photo: Pick<ObliquePhoto, 'widthPx' | 'heightPx'>, box: PixelBox): Plan {
  const full = fullLevel(photo);
  for (let down = 0; ; down++) {
    const factor = 2 ** down;
    const x0 = Math.floor(box.x / factor);
    const y0 = Math.floor(box.y / factor);
    const x1 = Math.ceil((box.x + box.width) / factor);
    const y1 = Math.ceil((box.y + box.height) / factor);
    const cols: [number, number] = [Math.floor(x0 / TILE), Math.floor((x1 - 1) / TILE)];
    const rows: [number, number] = [Math.floor(y0 / TILE), Math.floor((y1 - 1) / TILE)];
    const tiles = (cols[1] - cols[0] + 1) * (rows[1] - rows[0] + 1);
    const longest = Math.max(x1 - x0, y1 - y0);
    if ((longest <= CROP_MAX_PX && tiles <= CROP_MAX_TILES) || full - down <= 8) {
      return { level: full - down, factor, cols, rows };
    }
  }
}

export type Crop = {
  jpeg: Buffer;
  /** What the crop shows, in full-resolution pixels of the frame. */
  box: PixelBox;
  /** Crop pixels per full-resolution pixel (1, 0.5, 0.25 …). */
  scale: number;
};

/** Fetches the tiles over `box` and stitches them into one JPEG. */
export async function fetchCrop(
  client: ObliqueClient,
  photo: Pick<ObliquePhoto, 'image' | 'widthPx' | 'heightPx'>,
  box: PixelBox,
): Promise<Crop> {
  const plan = tilePlan(photo, box);
  const { factor } = plan;
  const start = (i: number) => i * TILE - (i > 0 ? OVERLAP : 0);
  const ox = start(plan.cols[0]);
  const oy = start(plan.rows[0]);
  const width = (plan.cols[1] + 1) * TILE + OVERLAP - ox;
  const height = (plan.rows[1] + 1) * TILE + OVERLAP - oy;
  const parts: OverlayOptions[] = [];
  for (let row = plan.rows[0]; row <= plan.rows[1]; row++) {
    for (let col = plan.cols[0]; col <= plan.cols[1]; col++) {
      const data = await client.tile(photo.image, plan.level, col, row);
      const meta = await sharp(data).metadata();
      if ((meta.width ?? 0) <= 1 || (meta.height ?? 0) <= 1) continue; // outside the image
      parts.push({ input: data, left: start(col) - ox, top: start(row) - oy });
    }
  }
  const x0 = Math.floor(box.x / factor);
  const y0 = Math.floor(box.y / factor);
  const w = Math.min(Math.ceil((box.x + box.width) / factor), Math.ceil(photo.widthPx / factor)) - x0;
  const h = Math.min(Math.ceil((box.y + box.height) / factor), Math.ceil(photo.heightPx / factor)) - y0;
  const canvas = await sharp({ create: { width, height, channels: 3, background: '#000000' } })
    .composite(parts)
    .png()
    .toBuffer();
  const jpeg = await sharp(canvas)
    .extract({ left: x0 - ox, top: y0 - oy, width: w, height: h })
    .jpeg({ quality: 85 })
    .toBuffer();
  return {
    jpeg,
    box: { x: x0 * factor, y: y0 * factor, width: w * factor, height: h * factor },
    scale: 1 / factor,
  };
}

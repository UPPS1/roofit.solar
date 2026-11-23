// FE-11.1: a quick photo check in the browser, right after the shot (roadmap D4). The customer can
// retake a blurry or dark photo while still standing there. Warnings travel with the photo (CC-10
// `qualityWarnings`) when the customer sends it anyway.
import type { PhotoQualityWarning } from '@roofit/contracts';

/** Grey pixels, row by row, 0–255. */
export type GreyImage = { width: number; height: number; data: Uint8ClampedArray | number[] };

export type QualityReport = {
  warnings: PhotoQualityWarning[];
  /** Mean brightness 0–255. */
  brightness: number;
  /** Share of pixels at full white, 0–1. */
  clipped: number;
  /** Variance of the Laplacian on the analysis image: higher is sharper. */
  sharpness: number;
};

/** The analysis image's longer side. Sharpness thresholds are tuned for this size. */
export const ANALYSIS_PX = 512;
const DARK_BELOW = 55;
const CLIPPED_ABOVE = 0.25;
const BLURRY_BELOW = 60;
/** The shorter side of the original photo below this cannot show a wall's details. */
const MIN_SHORT_SIDE_PX = 960;

export function analyseGrey(img: GreyImage, original: { width: number; height: number }): QualityReport {
  const { width: w, height: h, data } = img;
  let sum = 0;
  let white = 0;
  for (let i = 0; i < w * h; i++) {
    const v = data[i] ?? 0;
    sum += v;
    if (v >= 250) white++;
  }
  const n = Math.max(1, w * h);
  const brightness = sum / n;
  const clipped = white / n;

  // 4-neighbour Laplacian over the inner pixels
  let lsum = 0;
  let lsq = 0;
  let count = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap =
        4 * (data[i] ?? 0) -
        (data[i - 1] ?? 0) -
        (data[i + 1] ?? 0) -
        (data[i - w] ?? 0) -
        (data[i + w] ?? 0);
      lsum += lap;
      lsq += lap * lap;
      count++;
    }
  }
  const mean = count ? lsum / count : 0;
  const sharpness = count ? lsq / count - mean * mean : 0;

  const warnings: PhotoQualityWarning[] = [];
  if (sharpness < BLURRY_BELOW) warnings.push('blurry');
  if (brightness < DARK_BELOW) warnings.push('dark');
  if (clipped > CLIPPED_ABOVE) warnings.push('overexposed');
  if (Math.min(original.width, original.height) < MIN_SHORT_SIDE_PX) warnings.push('low_resolution');
  return { warnings, brightness, clipped, sharpness };
}

/** Decodes the photo, scales it down and checks it. Null when the browser cannot decode it (HEIC). */
export async function checkPhoto(file: Blob): Promise<QualityReport | null> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return null;
  }
  try {
    const scale = Math.min(1, ANALYSIS_PX / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, width, height);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const grey = new Uint8ClampedArray(width * height);
    for (let i = 0; i < grey.length; i++)
      grey[i] = 0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!;
    return analyseGrey({ width, height, data: grey }, { width: bitmap.width, height: bitmap.height });
  } finally {
    bitmap.close();
  }
}

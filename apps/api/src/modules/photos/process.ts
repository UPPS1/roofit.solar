// Customer photo normalisation (CC-7): every upload becomes a plain JPEG, at most 1568 px on the
// longer side (what the model looks at without downscaling it again), with all metadata removed:
// sharp writes no EXIF, XMP or ICC unless asked to, so GPS position, camera and time are gone.
// The orientation from EXIF is applied to the pixels first, so the photo still stands upright.
import sharp from 'sharp';

export const MAX_PHOTO_PX = 1568;
const JPEG_QUALITY = 85;
/** Refuse decompression bombs: 60 megapixels is more than any phone camera. */
const MAX_INPUT_PIXELS = 60_000_000;

export type PhotoFormat = 'jpeg' | 'png' | 'webp' | 'heic';

export class UnsupportedPhotoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedPhotoError';
  }
}

const HEIC_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1']);

/**
 * The format from the file's first bytes. The declared content type is not trusted, and anything else
 * (SVG, GIF, TIFF, PDF, …) is refused before it reaches a decoder.
 */
export function sniffPhotoFormat(buf: Buffer): PhotoFormat | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (
    buf.length >= 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'png';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP')
    return 'webp';
  if (buf.length >= 12 && buf.toString('latin1', 4, 8) === 'ftyp') {
    const brand = buf.toString('latin1', 8, 12);
    if (HEIC_BRANDS.has(brand)) return 'heic';
  }
  return null;
}

export type NormalizedPhoto = { jpeg: Buffer; widthPx: number; heightPx: number };

export async function normalizePhoto(input: Buffer): Promise<NormalizedPhoto> {
  const format = sniffPhotoFormat(input);
  if (format === null) throw new UnsupportedPhotoError('not a JPEG, PNG, WebP or HEIC file');
  try {
    const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' })
      .rotate()
      .resize({ width: MAX_PHOTO_PX, height: MAX_PHOTO_PX, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    return { jpeg: data, widthPx: info.width, heightPx: info.height };
  } catch (err) {
    // e.g. HEIC (HEVC) with a sharp build without that decoder, or a truncated file
    throw new UnsupportedPhotoError(`${format} could not be decoded: ${String(err)}`);
  }
}

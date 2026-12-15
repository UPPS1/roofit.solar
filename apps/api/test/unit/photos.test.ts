// AI-2 (CC-7): customer photos without a database: format sniffing, metadata stripping and
// downscaling, the storage, and what the agent gets in the kickoff.
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { SYSTEM_PROMPT } from '../../src/ai/refiner/agent-config';
import { loadConfig } from '../../src/config';
import {
  MAX_PHOTO_PX,
  normalizePhoto,
  sniffPhotoFormat,
  UnsupportedPhotoError,
} from '../../src/modules/photos/process';
import { photoExpiry } from '../../src/modules/photos/service';
import { createLocalPhotoStorage, createMemoryPhotoStorage, photoKey } from '../../src/storage/photo-storage';

const REQUEST = '3f30e55c-9687-414a-8618-4349822445d7';
const PHOTO = 'a1b2c3d4-0000-4000-8000-000000000001';

/** A phone-like photo: 4000×3000, EXIF with GPS position, camera and orientation 6 (rotate 90°). */
async function phonePhoto(format: 'jpeg' | 'png' | 'webp' = 'jpeg'): Promise<Buffer> {
  const img = sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#8a6' } })
    .withMetadata({ orientation: 6 })
    .withExif({
      IFD0: { Make: 'TestPhone', Model: 'X1' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '58/1 21/1 5544/100',
        GPSLongitudeRef: 'E',
        GPSLongitude: '24/1 34/1 1956/100',
      },
    });
  return img.toFormat(format).toBuffer();
}

describe('photo format (CC-7)', () => {
  it('trusts the first bytes, not the name or declared type; refuses SVG, GIF and text', async () => {
    expect(sniffPhotoFormat(await phonePhoto('jpeg'))).toBe('jpeg');
    expect(sniffPhotoFormat(await phonePhoto('png'))).toBe('png');
    expect(sniffPhotoFormat(await phonePhoto('webp'))).toBe('webp');
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(16)]);
    expect(sniffPhotoFormat(heic)).toBe('heic');
    const avif = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypavif'), Buffer.alloc(16)]);
    expect(sniffPhotoFormat(avif)).toBeNull();
    expect(sniffPhotoFormat(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffPhotoFormat(Buffer.from('GIF89a......'))).toBeNull();
    expect(sniffPhotoFormat(Buffer.alloc(0))).toBeNull();
  });

  it('a file that is not a photo, or a broken one, is an UnsupportedPhotoError', async () => {
    await expect(normalizePhoto(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).rejects.toThrow(
      UnsupportedPhotoError,
    );
    const truncated = (await phonePhoto()).subarray(0, 400);
    await expect(normalizePhoto(truncated)).rejects.toThrow(UnsupportedPhotoError);
    const fakeHeic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(64)]);
    await expect(normalizePhoto(fakeHeic)).rejects.toThrow(UnsupportedPhotoError);
  });
});

describe('normalizePhoto (CC-7)', () => {
  it('removes EXIF (GPS, camera), applies the orientation and downscales to ≤ 1568 px as JPEG', async () => {
    const input = await phonePhoto();
    const before = await sharp(input).metadata();
    expect(before.exif).toBeDefined(); // the test photo really has a GPS position
    expect(before.orientation).toBe(6);
    expect(input.includes(Buffer.from('TestPhone'))).toBe(true);

    for (const format of ['jpeg', 'png', 'webp'] as const) {
      const out = await normalizePhoto(await phonePhoto(format));
      const meta = await sharp(out.jpeg).metadata();
      expect(meta.format).toBe('jpeg');
      expect(meta.exif).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      expect(meta.icc).toBeUndefined();
      expect(meta.orientation).toBeUndefined();
      expect(out.jpeg.includes(Buffer.from('TestPhone'))).toBe(false);
      if (format === 'jpeg') {
        // orientation 6: the stored photo is upright (portrait)
        expect([out.widthPx, out.heightPx]).toEqual([1176, MAX_PHOTO_PX]);
      }
      expect(Math.max(out.widthPx, out.heightPx)).toBe(MAX_PHOTO_PX);
      expect([meta.width, meta.height]).toEqual([out.widthPx, out.heightPx]);
    }
  });

  it('never enlarges a small photo', async () => {
    const small = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#345' } })
      .png()
      .toBuffer();
    const out = await normalizePhoto(small);
    expect([out.widthPx, out.heightPx]).toEqual([640, 480]);
  });
});

describe('photo storage (CC-7)', () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it('local directory: put, get, delete; owner-only files; a missing file is null', async () => {
    dir = mkdtempSync(join(tmpdir(), 'roofit-photos-'));
    const storage = createLocalPhotoStorage(dir);
    const key = photoKey(REQUEST, PHOTO);
    await storage.put(key, Buffer.from('jpeg'));
    expect((await storage.get(key))?.toString()).toBe('jpeg');
    expect(readdirSync(join(dir, REQUEST))).toEqual([`${PHOTO}.jpg`]);
    // Windows has no POSIX file modes (statSync reports 0o666 there)
    if (process.platform !== 'win32') expect(statSync(join(dir, key)).mode & 0o777).toBe(0o600);
    await storage.delete(key);
    expect(await storage.get(key)).toBeNull();
    await storage.delete(key); // deleting twice is fine
  });

  it('only generated keys: nothing from the client can name a path', async () => {
    dir = mkdtempSync(join(tmpdir(), 'roofit-photos-'));
    const storage = createLocalPhotoStorage(dir);
    expect(() => photoKey('../../etc', 'passwd')).toThrow(/invalid photo key/);
    await expect(storage.get('../outside.jpg')).rejects.toThrow(/invalid photo key/);
    const memory = createMemoryPhotoStorage();
    await expect(memory.put('x/../../y.jpg', Buffer.from('x'))).rejects.toThrow(/invalid photo key/);
  });

  it('PHOTO_STORAGE_DIR is absolute in the config (default data/photos)', () => {
    const c = loadConfig({ NODE_ENV: 'test' });
    expect(c.photoStorageDir).toBe(join(process.cwd(), 'data/photos'));
    expect(loadConfig({ NODE_ENV: 'test', PHOTO_STORAGE_DIR: '/srv/photos' }).photoStorageDir).toBe(
      resolve('/srv/photos'), // C:\srv\photos on Windows
    );
  });

  it('retention: a photo expires RETENTION_MONTHS after the request', () => {
    expect(photoExpiry(new Date('2026-11-21T10:00:00Z'), 24).toISOString()).toBe('2028-11-21T10:00:00.000Z');
  });
});

describe('the agent and customer photos (CC-7)', () => {
  it('the system prompt explains customer photos and forbids describing people', () => {
    expect(SYSTEM_PROMPT).toContain('Customer photos:');
    expect(SYSTEM_PROMPT).toContain('kliendi foto 2');
    expect(SYSTEM_PROMPT).toMatch(/Never describe people, faces/);
  });
});

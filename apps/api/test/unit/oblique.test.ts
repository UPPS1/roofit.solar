// Roadmap A1 (ADR 0004): Fotoladu list parser, ground → image geometry, photos per wall, client.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { exteriorWalls, type EdgeLike, type FacetLike } from '../../src/facade/walls';
import {
  angleBetween,
  chooseForWalls,
  createFotoladuClient,
  obliqueCredit,
  ObliqueError,
  parseFotoladuList,
  photoGeometry,
  photosToDownload,
  usablePhotos,
  type ObliquePhoto,
  type WallLike,
} from '../../src/providers/oblique';

const require = createRequire(import.meta.url);
// saved Fotoladu pages (2026-11-23), trimmed: Pilliroo 11 and a point in Tallinn centre
const page = (name: string) =>
  readFileSync(new URL(`../../test-data/oblique/${name}`, import.meta.url)).toString('latin1');
const pilliroo = page('pilliroo-11.html');
const tallinn = page('tallinn-centre.html');
const measurement = JSON.parse(
  readFileSync(require.resolve('@roofit/contracts/fixtures/measurements/pilliroo-11.json'), 'utf8'),
) as { facets: FacetLike[]; edges: EdgeLike[] };
const walls = exteriorWalls(measurement.facets, measurement.edges);
const today = new Date('2026-11-23T12:00:00Z');

describe('Fotoladu list (A1)', () => {
  const photos = parseFotoladuList(pilliroo);

  it('reads every photo once, newest first, with size, date, altitude and ground corners', () => {
    expect(photos.length).toBeGreaterThan(30);
    expect(new Set(photos.map((p) => p.id)).size).toBe(photos.length);
    expect(photos[0]).toEqual({
      id: '8313240',
      image: '2024-05-03-16-06-54_K2',
      folder: 'img/a7r3/2024-05/03',
      widthPx: 7952,
      heightPx: 5304,
      takenOn: '2024-05-03',
      flightAltitudeM: 1250,
      direction: 'k2',
      // x1..y4 are bottom-right, top-right, top-left, bottom-left
      groundCorners: {
        bottomRight: [24.5822825169773, 58.3644912105438],
        topRight: [24.5783996893749, 58.3702323273941],
        topLeft: [24.5661846963074, 58.36657686777],
        bottomLeft: [24.572885209267, 58.3617378848071],
      },
      positionChecked: true,
    });
    expect(obliqueCredit(photos[0]!)).toBe('Kaldaerofoto 2024-05-03, Maa- ja Ruumiamet');
  });

  it('photos before 2017 have no corners and are not used', () => {
    const old = photos.filter((p) => p.takenOn < '2017');
    expect(old.length).toBeGreaterThan(0);
    for (const p of old) {
      expect(p.groundCorners).toBeNull();
      expect(p.positionChecked).toBe(false);
    }
    expect(usablePhotos(old)).toEqual([]);
  });

  it('direction from the file name', () => {
    const dirs = new Set(parseFotoladuList(tallinn).map((p) => p.direction));
    expect([...dirs].sort()).toEqual(['backward', 'forward', 'k1', 'k2', 'left', 'right', 'unknown']);
  });

  it('a changed page fails loudly instead of returning no photos', () => {
    expect(() => parseFotoladuList('<html><body>Hooldus</body></html>')).toThrow(
      expect.objectContaining({ code: 'OBLIQUE_FORMAT_CHANGED' }),
    );
    // one more argument in the calls: the photos are there, but not in the known shape
    const shifted = pilliroo.replaceAll(',2,2024-05-03,5)', ',2,2024-05-03,5,1)');
    expect(() => parseFotoladuList(shifted)).toThrow(ObliqueError);
    // the viewer without any photos is an empty list
    const empty = pilliroo.replace(/pilt\('\d+'[^;]*;/g, '');
    expect(parseFotoladuList(empty)).toEqual([]);
  });

  it('ignores file names that would not be a safe URL', () => {
    const evil = pilliroo.replaceAll("'2024-05-03-16-06-54_K2'", "'../../etc/passwd'");
    expect(parseFotoladuList(evil).find((p) => p.id === '8313240')).toBeUndefined();
  });
});

describe('ground → image (A1)', () => {
  const photo = parseFotoladuList(pilliroo)[0]!;
  const geometry = photoGeometry({ ...photo, groundCorners: photo.groundCorners! })!;

  it('the corners land on the image corners', () => {
    const c = photo.groundCorners!;
    const close = (p: { x: number; y: number } | null, x: number, y: number) => {
      expect(p!.x).toBeCloseTo(x, 3);
      expect(p!.y).toBeCloseTo(y, 3);
    };
    close(geometry.toImage(c.topLeft), 0, 0);
    close(geometry.toImage(c.topRight), 7952, 0);
    close(geometry.toImage(c.bottomRight), 7952, 5304);
    close(geometry.toImage(c.bottomLeft), 0, 5304);
  });

  it('looks from the near edge to the far edge: this one north-north-west, oblique', () => {
    expect(geometry.viewAzimuthDeg).toBeGreaterThan(325);
    expect(geometry.viewAzimuthDeg).toBeLessThan(340);
    expect(geometry.obliqueness).toBeGreaterThan(1.2);
    // Pilliroo 11 lies inside this frame
    const house = geometry.toImage([24.5722, 58.36545])!;
    expect(house.x).toBeGreaterThan(0);
    expect(house.x).toBeLessThan(7952);
    expect(house.y).toBeGreaterThan(0);
    expect(house.y).toBeLessThan(5304);
  });

  it('angles wrap around north', () => {
    expect(angleBetween(350, 10)).toBe(20);
    expect(angleBetween(10, 350)).toBe(20);
    expect(angleBetween(0, 180)).toBe(180);
  });
});

describe('photos per wall (A1)', () => {
  const photos = parseFotoladuList(pilliroo);

  it('Pilliroo 11: every wall gets a photo that looks at it', () => {
    expect(walls.length).toBeGreaterThan(3);
    const choices = chooseForWalls(walls, photos, { today });
    for (const choice of choices) {
      expect(choice.candidates.length, choice.wallId).toBeGreaterThan(0);
      for (const c of choice.candidates) expect(c.viewAngleDeg).toBeLessThanOrEqual(60);
      const scores = choice.candidates.map((c) => c.score);
      expect(scores).toEqual([...scores].sort((a, b) => b - a));
    }
  });

  it('a photo older than the building model is kept, with a warning, after the rest', () => {
    const choices = chooseForWalls(walls, photos, { today, modelYear: 2020, perWall: 50 });
    for (const choice of choices) {
      const warned = choice.candidates.map((c) => c.warnings.includes('OLDER_THAN_MODEL'));
      const firstWarned = warned.indexOf(true);
      if (firstWarned >= 0) expect(warned.slice(firstWarned).every(Boolean)).toBe(true);
      for (const c of choice.candidates) {
        const taken = photos.find((p) => p.id === c.photoId)!.takenOn;
        expect(c.warnings.includes('OLDER_THAN_MODEL')).toBe(taken < '2020');
      }
    }
  });

  it('a camera behind the wall does not see it; a wall outside the frame neither', () => {
    const photo = photos[0]!; // looks north-north-west
    const center: [number, number] = [24.5722, 58.36545];
    const wall = (facingDeg: number, start = center): WallLike => ({
      id: `w${facingDeg}`,
      start,
      end: [start[0] + 0.0001, start[1]],
      facingDeg,
    });
    const [south, north, far] = chooseForWalls([wall(160), wall(340), wall(160, [25.2, 58.9])], [photo], {
      today,
    });
    expect(south!.candidates.map((c) => c.photoId)).toEqual([photo.id]);
    expect(north!.candidates).toEqual([]);
    expect(far!.candidates).toEqual([]);
  });

  it('downloads every wall’s best photo first, each once, at most the limit', () => {
    const choices = chooseForWalls(walls, photos, { today });
    const ids = photosToDownload(choices, 8);
    expect(ids.length).toBeLessThanOrEqual(8);
    expect(new Set(ids).size).toBe(ids.length);
    const bests = [...new Set(choices.map((c) => c.candidates[0]!.photoId))];
    expect(ids.slice(0, bests.length)).toEqual(bests.slice(0, 8));
    expect(photosToDownload(choices, 2)).toHaveLength(2);
  });
});

describe('Fotoladu client (A1)', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

  function fake(responses: (() => Response)[]) {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    let t = 0;
    const waits: number[] = [];
    const client = createFotoladuClient({
      userAgent: 'roofit.solar (+test)',
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, headers: init.headers as Record<string, string> });
        return responses.shift()!();
      }) as typeof fetch,
      now: () => t,
      sleep: async (ms) => {
        waits.push(ms);
        t += ms;
      },
    });
    return { client, calls, waits };
  }
  const html = () =>
    new Response(Buffer.from(pilliroo, 'latin1'), {
      headers: { 'content-type': 'text/html; charset=windows-1257' },
    });

  it('lists a point with our User-Agent and reads the page', async () => {
    const { client, calls } = fake([html]);
    const photos = await client.list(24.5722, 58.36545);
    expect(photos[0]!.id).toBe('8313240');
    expect(calls[0]!.url).toBe('https://fotoladu.maaruum.ee/etak.php?B=58.36545&L=24.57220');
    expect(calls[0]!.headers['User-Agent']).toBe('roofit.solar (+test)');
  });

  it('one request a second, also when several start at once', async () => {
    const image = () => new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
    const { client, calls, waits } = fake([html, image, image]);
    const photo = { folder: 'img/a7r3/2024-05/03', image: '2024-05-03-16-06-54_K2' };
    const [list, a, b] = await Promise.all([
      client.list(24.5722, 58.36545),
      client.preview(photo),
      client.preview(photo),
    ]);
    expect(list.length).toBeGreaterThan(0);
    expect(a.equals(jpeg) && b.equals(jpeg)).toBe(true);
    expect(waits).toEqual([1000, 1000]);
    expect(calls[1]!.url).toBe(
      'https://fotoladu.maaruum.ee/data/img/a7r3/2024-05/03/hd/2024-05-03-16-06-54_K2.jpg',
    );
  });

  it('down, refused or not what we asked for', async () => {
    const photo = { folder: 'img/a7r3/2024-05/03', image: 'x' };
    const { client } = fake([
      () => new Response('', { status: 503 }),
      () => {
        throw new TypeError('fetch failed');
      },
      () => new Response('<html>Sisene</html>', { headers: { 'content-type': 'text/html' } }),
      () => new Response('nope', { headers: { 'content-type': 'image/jpeg' } }),
    ]);
    await expect(client.list(24.57, 58.36)).rejects.toMatchObject({ code: 'OBLIQUE_UNAVAILABLE' });
    await expect(client.list(24.57, 58.36)).rejects.toMatchObject({ code: 'OBLIQUE_UNAVAILABLE' });
    await expect(client.preview(photo)).rejects.toMatchObject({ code: 'OBLIQUE_FORMAT_CHANGED' });
    await expect(client.preview(photo)).rejects.toMatchObject({ code: 'OBLIQUE_FORMAT_CHANGED' });
  });

  it('only Estonian coordinates and Fotoladu file names', async () => {
    const { client, calls } = fake([]);
    await expect(client.list(2.35, 48.85)).rejects.toThrow(RangeError);
    await expect(client.preview({ folder: '../secret', image: 'x' } as ObliquePhoto)).rejects.toThrow(
      RangeError,
    );
    expect(calls).toEqual([]);
  });
});

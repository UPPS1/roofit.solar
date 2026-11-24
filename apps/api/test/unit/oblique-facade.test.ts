// Roadmap A3: walls from the oblique house crops — the wall corners from the camera pose, how the facade
// reader uses them, and the photos it gets (Pilliroo 11, a real Fotoladu frame, no database).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import type { Db } from '../../src/db';
import { applyGuess } from '../../src/facade/apply';
import { obliqueNote } from '../../src/facade/read';
import { isUsableQuad, MIN_OBLIQUE_QUAD_AREA_PX, type WallQuad } from '../../src/facade/rectify';
import { exteriorWalls, type EdgeLike, type FacetLike } from '../../src/facade/walls';
import { obliqueFacadeImages, wallQuadsOnCrop } from '../../src/oblique/facade';
import type { StoredCrop } from '../../src/oblique/find';
import { cornerPose, originOf, type StoredPose } from '../../src/oblique/pose';
import { houseBox, parseFotoladuList, photoGeometry, usablePhotos } from '../../src/providers/oblique';
import { createMemoryPhotoStorage, photoKey } from '../../src/storage/photo-storage';
import { projectPoint, toLocal } from '@roofit/roof-geometry';

const require = createRequire(import.meta.url);
const measurement = JSON.parse(
  readFileSync(require.resolve('@roofit/contracts/fixtures/measurements/pilliroo-11.json'), 'utf8'),
) as { facets: FacetLike[]; edges: EdgeLike[] };
const walls = exteriorWalls(measurement.facets, measurement.edges);
const photos = usablePhotos(
  parseFotoladuList(
    readFileSync(new URL('../../test-data/oblique/pilliroo-11.html', import.meta.url)).toString('latin1'),
  ),
);
const origin = originOf(measurement.facets);
const points = measurement.facets.flatMap((f) => (f.polygon?.coordinates?.[0] ?? []) as [number, number][]);

const areaOf = (q: WallQuad) => {
  const p = [q.groundLeft, q.groundRight, q.eaveRight, q.eaveLeft];
  return Math.abs(p.reduce((s, a, i) => s + a.x * p[(i + 1) % 4]!.y - p[(i + 1) % 4]!.x * a.y, 0)) / 2;
};

/** The frame that sees one wall the most squarely (its biggest wall), its corner pose and a crop (scale 1). */
const setup = (() => {
  let best: {
    photo: (typeof photos)[number]['photo'];
    pose: StoredPose;
    crop: StoredCrop;
    quads: Record<string, WallQuad>;
    biggest: number;
  } | null = null;
  for (const { photo, geometry } of photos) {
    const pose: StoredPose = {
      ...cornerPose(photo.groundCorners!, photo.widthPx, photo.heightPx, origin)!,
      origin,
      source: 'corners',
    };
    const box = houseBox(photo, geometry, points, { heightM: 9 });
    if (!box) continue;
    const crop: StoredCrop = { ...box, scale: 1, storageKey: 'x' };
    const quads = wallQuadsOnCrop(pose, crop, walls);
    const biggest = Math.max(0, ...Object.values(quads).map(areaOf));
    if (!best || biggest > best.biggest) best = { photo, pose, crop, quads, biggest };
  }
  return best!;
})();

describe('wall corners on an oblique crop (A3)', () => {
  it('the walls the camera sees get a quad: foot at the ground, top at the eave, left = the wall start', () => {
    const ids = Object.keys(setup.quads);
    expect(ids.length).toBeGreaterThan(0);
    const wall = walls.find((w) => w.id === ids[0])!;
    const q = setup.quads[wall.id]!;
    const l = toLocal(wall.start);
    const start = projectPoint(setup.pose, { x: l.x - origin.x, y: l.y - origin.y, z: 0 })!;
    expect(q.groundLeft.x).toBeCloseTo(start.x - setup.crop.x, 3);
    expect(q.groundLeft.y).toBeCloseTo(start.y - setup.crop.y, 3);
    // the eave is higher in the image than the foot
    expect(q.eaveLeft.y).toBeLessThan(q.groundLeft.y);
    expect(q.eaveRight.y).toBeLessThan(q.groundRight.y);
    // `only` keeps just those walls
    expect(Object.keys(wallQuadsOnCrop(setup.pose, setup.crop, walls, new Set([wall.id])))).toEqual([
      wall.id,
    ]);
  });
});

describe('smallest usable wall (A5)', () => {
  it('a small quad is too small in a phone photo but usable on an oblique crop', () => {
    const quad = {
      groundLeft: { x: 0, y: 60 },
      groundRight: { x: 120, y: 60 },
      eaveRight: { x: 120, y: 30 },
      eaveLeft: { x: 0, y: 30 },
    };
    expect(isUsableQuad(quad)).toBe(false);
    expect(isUsableQuad(quad, MIN_OBLIQUE_QUAD_AREA_PX)).toBe(true);
  });
});

describe('the facade reader with known corners (A3)', () => {
  // the biggest wall on the crop, so a window in it is many pixels
  const quadArea = (q: WallQuad) => {
    const p = [q.groundLeft, q.groundRight, q.eaveRight, q.eaveLeft];
    return Math.abs(p.reduce((s, a, i) => s + a.x * p[(i + 1) % 4]!.y - p[(i + 1) % 4]!.x * a.y, 0)) / 2;
  };
  const wallId = Object.entries(setup.quads).sort((a, b) => quadArea(b[1]) - quadArea(a[1]))[0]![0];
  const known = setup.quads[wallId]!;
  const image = { widthPx: Math.round(setup.crop.width), heightPx: Math.round(setup.crop.height) };
  // a window in the middle of the known quad, a third of its width and height
  const mid = (a: { x: number; y: number }, b: { x: number; y: number }, t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  const tl = mid(
    mid(known.groundLeft, known.eaveLeft, 0.7),
    mid(known.groundRight, known.eaveRight, 0.7),
    0.4,
  );
  const br = mid(
    mid(known.groundLeft, known.eaveLeft, 0.35),
    mid(known.groundRight, known.eaveRight, 0.35),
    0.6,
  );
  const window = {
    kind: 'window',
    x: Math.min(tl.x, br.x),
    y: Math.min(tl.y, br.y),
    w: Math.abs(br.x - tl.x),
    h: Math.abs(br.y - tl.y),
  };
  const offQuad = {
    groundLeft: [known.groundLeft.x + 60, known.groundLeft.y],
    groundRight: [known.groundRight.x + 60, known.groundRight.y],
    eaveRight: [known.eaveRight.x + 60, known.eaveRight.y],
    eaveLeft: [known.eaveLeft.x + 60, known.eaveLeft.y],
  };
  const guess = (quad: boolean) => ({
    photos: [{ index: 0, walls: [{ id: wallId, ...(quad ? offQuad : {}), openings: [window] }] }],
  });

  it('a measured pose: its corners are used, the window lands in the middle, the wall says oblique', () => {
    const out = applyGuess(walls, guess(true), 1, {
      imageSizes: [image],
      imageKinds: ['oblique'],
      knownQuads: [setup.quads],
      trustKnown: [true],
    });
    const wall = out.walls.find((w) => w.id === wallId)!;
    expect(wall.accuracy).toBe('measured');
    expect(wall.sources).toEqual(['oblique']);
    expect(wall.openings).toHaveLength(1);
    expect(wall.openings[0]!.centerAlong).toBeCloseTo(0.5, 1);
  });

  it('a rough pose: the model’s own corners win; without them the known ones stand in', () => {
    const own = applyGuess(walls, guess(true), 1, {
      imageSizes: [image],
      imageKinds: ['oblique'],
      knownQuads: [setup.quads],
      trustKnown: [false],
    });
    const fallback = applyGuess(walls, guess(false), 1, {
      imageSizes: [image],
      imageKinds: ['oblique'],
      knownQuads: [setup.quads],
      trustKnown: [false],
    });
    const a = own.walls.find((w) => w.id === wallId)!.openings[0];
    const b = fallback.walls.find((w) => w.id === wallId)!.openings[0]!;
    expect(b.centerAlong).toBeCloseTo(0.5, 1);
    // the model's quad is 60 px to the right, so the same window sits further left on it (or off it)
    if (a) expect(a.centerAlong).toBeLessThan(b.centerAlong);
    // a customer photo without corners stays a customer photo
    expect(
      applyGuess(walls, guess(false), 1, { imageSizes: [image] }).walls.find((w) => w.id === wallId)!.sources,
    ).toBeUndefined();
  });

  it('the prompt line names the photo and gives the corners, with how far to trust them', () => {
    const input = {
      imageNotes: ['Maa- ja Ruumiamet oblique aerial photo, taken 2024-05-03'],
      knownQuads: [setup.quads],
      trustKnown: [true],
    };
    const line = obliqueNote(input, 0);
    expect(line).toContain(' — Maa- ja Ruumiamet oblique aerial photo, taken 2024-05-03');
    expect(line).toContain(
      `${wallId} groundLeft [${Math.round(known.groundLeft.x)},${Math.round(known.groundLeft.y)}]`,
    );
    expect(line).toContain('These corners are measured');
    expect(obliqueNote({ ...input, trustKnown: [false] }, 0)).toContain('rough camera pose');
    expect(obliqueNote({}, 0)).toBe('');
  });
});

describe('oblique photos for the facade reader (A3)', () => {
  it('crops with a pose and walls in view, trusted when corrected or fitted on the edges', async () => {
    const storage = createMemoryPhotoStorage();
    const requestId = '11111111-1111-4111-8111-111111111111';
    const key = photoKey(requestId, '22222222-2222-4222-8222-222222222222');
    await storage.put(
      key,
      await sharp({ create: { width: 8, height: 8, channels: 3, background: '#888' } })
        .jpeg()
        .toBuffer(),
    );
    const geometry = photoGeometry({ ...setup.photo, groundCorners: setup.photo.groundCorners! })!;
    const row = (sourceId: string, over: Record<string, unknown>) => ({
      sourceId,
      takenOn: setup.photo.takenOn,
      flightAltitudeM: setup.photo.flightAltitudeM,
      viewAzimuthDeg: geometry.viewAzimuthDeg,
      widthPx: setup.photo.widthPx,
      groundCorners: setup.photo.groundCorners,
      walls: Object.keys(setup.quads).map((wallId, rank) => ({ wallId, rank, warnings: [] })),
      crop: { ...setup.crop, storageKey: key },
      pose: setup.pose,
      ...over,
    });
    const rows = [
      row('a', { pose: { ...setup.pose, source: 'admin' } }),
      row('b', {}),
      row('c', { crop: null }),
      row('d', { pose: null }),
    ];
    const db = { obliquePhoto: { findMany: async () => rows } } as unknown as Db;
    const images = await obliqueFacadeImages(db, storage, requestId, walls);
    expect(images.map((i) => [i.sourceId, i.trust])).toEqual([
      ['a', true],
      ['b', false],
    ]);
    expect(Object.keys(images[0]!.knownQuads).sort()).toEqual(Object.keys(setup.quads).sort());
    expect(images[0]!.note).toMatch(/^Maa- ja Ruumiamet oblique aerial photo, taken \d{4}-\d{2}-\d{2}/);
    expect(images[0]!.note).not.toMatch(/24\.57|58\.36|Pilliroo/);
  });
});

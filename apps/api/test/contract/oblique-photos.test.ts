// CC-11 (A4.1): oblique aerial photos for staff against the seeded database. The rows are written
// directly (the Fotoladu search is A1, tested on its own): one Pilliroo photo with a house crop and a
// pose from its real ground corners, one without. Crops go to an in-memory storage.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { ObliquePhoto, ObliquePhotoList } from '@roofit/contracts';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { DbConnection, Prisma } from '../../src/db';
import { exteriorWalls, type EdgeLike, type FacetLike } from '../../src/facade/walls';
import { cornerPose, originOf, type StoredPose } from '../../src/oblique/pose';
import { houseBox, parseFotoladuList, usablePhotos } from '../../src/providers/oblique';
import { createMemoryPhotoStorage, photoKey } from '../../src/storage/photo-storage';
import { buildTestApp, type TestApp } from '../helpers/app';
import { createTestStaff, loginCookie } from '../helpers/auth';
import { expectMatchesContract } from '../helpers/contract';
import { createTestDb } from '../helpers/db';

const STAFF = 'admin-oblique@auth.test';
const PILLIROO = '435acb8b-8214-424d-a053-dd3ddaf5fb43'; // measured
const QUEUED = '3f30e55c-9687-414a-8618-4349822445d7'; // no measurement yet
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

const photos = usablePhotos(
  parseFotoladuList(
    readFileSync(new URL('../../test-data/oblique/pilliroo-11.html', import.meta.url)).toString('latin1'),
  ),
);

let db: DbConnection;
let staffId: string;
let facets: FacetLike[];
let edges: EdgeLike[];
beforeAll(async () => {
  db = createTestDb();
  staffId = (await createTestStaff(db, STAFF)).id;
  const m = await db.roofMeasurement.findFirst({
    where: { requestId: PILLIROO },
    orderBy: { measuredAt: 'desc' },
  });
  facets = m!.facets as unknown as FacetLike[];
  edges = (m!.edges ?? []) as unknown as EdgeLike[];
});
afterAll(async () => {
  await db.user.delete({ where: { id: staffId } });
  await db.$disconnect();
});

let t: TestApp | undefined;
afterEach(async () => {
  await t?.app.close();
  t = undefined;
  await db.obliquePhoto.deleteMany({ where: { requestId: { in: [PILLIROO, QUEUED] } } });
});

/** Stores two oblique photos of Pilliroo: one with a crop and a corner pose, one without. */
async function seed(storage: ReturnType<typeof createMemoryPhotoStorage>) {
  const wall = exteriorWalls(facets, edges)[0]!;
  const { photo, geometry } = photos[0]!;
  const origin = originOf(facets);
  const pose = cornerPose(photo.groundCorners!, photo.widthPx, photo.heightPx, origin)!;
  const points = facets.flatMap((f) => (f.polygon?.coordinates?.[0] ?? []) as [number, number][]);
  const box = houseBox(photo, geometry, points, { heightM: 9 })!;
  const crop = { ...box, scale: 0.5 };
  const width = Math.round(box.width * crop.scale);
  const height = Math.round(box.height * crop.scale);
  const cropId = randomUUID();
  const storageKey = photoKey(PILLIROO, cropId);
  await storage.put(
    storageKey,
    await sharp({ create: { width, height, channels: 3, background: '#888' } })
      .jpeg()
      .toBuffer(),
  );
  const stored: StoredPose = { ...pose, origin, source: 'corners', edgeCostBefore: 4.6, edgeCostAfter: 4.1 };
  const base = {
    requestId: PILLIROO,
    image: photo.image,
    folder: photo.folder,
    takenOn: photo.takenOn,
    flightAltitudeM: photo.flightAltitudeM,
    direction: photo.direction,
    widthPx: photo.widthPx,
    heightPx: photo.heightPx,
    groundCorners: photo.groundCorners as unknown as Prisma.InputJsonValue,
    viewAzimuthDeg: geometry.viewAzimuthDeg,
    fetchedAt: new Date('2026-11-23T10:00:00Z'),
    expiresAt: new Date('2028-11-23T10:00:00Z'),
  };
  const withCrop = randomUUID();
  const plain = randomUUID();
  await db.obliquePhoto.createMany({
    data: [
      {
        ...base,
        id: withCrop,
        sourceId: photo.id,
        walls: [
          {
            wallId: wall.id,
            facingDeg: wall.facingDeg,
            rank: 0,
            score: 0.8,
            viewAngleDeg: 12,
            foot: [],
            footPx: 100,
            warnings: [],
          },
        ],
        crop: { ...crop, storageKey } as unknown as Prisma.InputJsonValue,
        pose: stored as unknown as Prisma.InputJsonValue,
      },
      {
        ...base,
        id: plain,
        sourceId: `${photo.id}9`,
        walls: [
          {
            wallId: wall.id,
            facingDeg: wall.facingDeg,
            rank: 1,
            score: 0.6,
            viewAngleDeg: 30,
            foot: [],
            footPx: 80,
            warnings: ['OLDER_THAN_MODEL'],
          },
        ],
      },
    ],
  });
  return { wall, withCrop, plain, width, height };
}

const url = (id: string, rest = '') => `/v1/admin/roof-requests/${id}/oblique-photos${rest}`;

describe('oblique aerial photos for staff (CC-11)', () => {
  it('401 without a session; empty list before any search', async () => {
    t = await buildTestApp();
    expectMatchesContract(
      await t.app.inject({ method: 'GET', url: url(PILLIROO) }),
      'listObliquePhotos',
      401,
    );
    const cookie = await loginCookie(t.app, STAFF);
    const res = await t.app.inject({ method: 'GET', url: url(QUEUED), headers: { cookie } });
    expectMatchesContract(res, 'listObliquePhotos', 200);
    expect(res.json<ObliquePhotoList>()).toMatchObject({
      fetchedAt: null,
      walls: [],
      items: [],
      attribution: 'Maa- ja Ruumiamet',
    });
    expectMatchesContract(
      await t.app.inject({ method: 'GET', url: url(UNKNOWN), headers: { cookie } }),
      'listObliquePhotos',
      404,
    );
  });

  it('walls with their line, photos best first, credit, crop size, the roof drawn on the crop', async () => {
    const storage = createMemoryPhotoStorage();
    t = await buildTestApp({}, undefined, { photoStorage: storage });
    const { wall, withCrop, plain, width, height } = await seed(storage);
    const cookie = await loginCookie(t.app, STAFF);

    const res = await t.app.inject({ method: 'GET', url: url(PILLIROO), headers: { cookie } });
    expectMatchesContract(res, 'listObliquePhotos', 200);
    const list = res.json<ObliquePhotoList>();
    expect(list.fetchedAt).toBe('2026-11-23T10:00:00.000Z');
    expect(list.walls).toEqual([
      {
        id: wall.id,
        facingDeg: wall.facingDeg,
        line: { type: 'LineString', coordinates: [wall.start, wall.end] },
        photoIds: [withCrop, plain],
      },
    ]);
    const photo = list.items.find((p) => p.id === withCrop)!;
    expect(photo.credit).toMatch(/^Kaldaerofoto \d{4}-\d{2}-\d{2}, Maa- ja Ruumiamet$/);
    expect(photo.crop).toEqual({ widthPx: width, heightPx: height });
    expect(photo.pose).toEqual({
      source: 'corners',
      focalPx: Math.round(photo.pose!.focalPx),
      edgeDistancePx: 4.6,
    });
    expect(photo.outline!.rings.length).toBeGreaterThan(0);
    expect(photo.outline!.points.length).toBeGreaterThanOrEqual(4);
    expect(photo.outline!.points[0]!.id).toBe('v1');
    // the house is in its crop
    const inside = photo.outline!.points.filter((p) => p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height);
    expect(inside.length).toBeGreaterThan(photo.outline!.points.length / 2);
    const other = list.items.find((p) => p.id === plain)!;
    expect([other.crop, other.pose, other.outline]).toEqual([null, null, null]);
    expect(other.walls[0]!.warnings).toEqual(['OLDER_THAN_MODEL']);

    const crop = await t.app.inject({
      method: 'GET',
      url: url(PILLIROO, `/${withCrop}/crop`),
      headers: { cookie },
    });
    // an image: status and type (the contract helper reads JSON bodies)
    expect(crop.statusCode).toBe(200);
    expect(crop.headers['content-type']).toBe('image/jpeg');
    const meta = await sharp(crop.rawPayload).metadata();
    expect([meta.width, meta.height]).toEqual([width, height]);
    expectMatchesContract(
      await t.app.inject({ method: 'GET', url: url(PILLIROO, `/${plain}/crop`), headers: { cookie } }),
      'getObliqueCrop',
      404,
    );
  });

  it('admin clicks move the camera so the roof corners land where they were clicked', async () => {
    const storage = createMemoryPhotoStorage();
    t = await buildTestApp({}, undefined, { photoStorage: storage });
    const { withCrop, plain } = await seed(storage);
    const cookie = await loginCookie(t.app, STAFF);
    const before = (await t.app.inject({ method: 'GET', url: url(PILLIROO), headers: { cookie } }))
      .json<ObliquePhotoList>()
      .items.find((p) => p.id === withCrop)!;

    // the house is 14 px right and 9 px down of the drawn roof: click six corners there
    const clicks = before
      .outline!.points.slice(0, 6)
      .map((p) => ({ pointId: p.id, x: p.x + 14, y: p.y + 9 }));
    const post = (photoId: string, points: unknown) =>
      t!.app.inject({
        method: 'POST',
        url: url(PILLIROO, `/${photoId}/pose`),
        headers: { cookie },
        payload: { points },
      });
    const res = await post(withCrop, clicks);
    expectMatchesContract(res, 'correctObliquePose', 200);
    const after = res.json<ObliquePhoto>();
    expect(after.pose!.source).toBe('admin');
    expect(after.pose!.rmsPx).toBeLessThan(1.5);
    for (const c of clicks) {
      const p = after.outline!.points.find((q) => q.id === c.pointId)!;
      expect(Math.hypot(p.x - c.x, p.y - c.y)).toBeLessThan(2);
    }
    // stored: the list shows the corrected pose
    const listed = (await t.app.inject({ method: 'GET', url: url(PILLIROO), headers: { cookie } }))
      .json<ObliquePhotoList>()
      .items.find((p) => p.id === withCrop)!;
    expect(listed.pose!.source).toBe('admin');

    const unknown = await post(withCrop, [...clicks.slice(0, 3), { pointId: 'v999', x: 1, y: 1 }]);
    expectMatchesContract(unknown, 'correctObliquePose', 422);
    expect(unknown.json<{ errors: { field: string }[] }>().errors.map((e) => e.field)).toEqual([
      'points[3].pointId',
    ]);
    const twice = await post(withCrop, [clicks[0], clicks[0], clicks[1], clicks[2]]);
    expectMatchesContract(twice, 'correctObliquePose', 422);
    expectMatchesContract(await post(withCrop, clicks.slice(0, 3)), 'correctObliquePose', 422);
    expectMatchesContract(await post(plain, clicks), 'correctObliquePose', 409);
    expectMatchesContract(await post(UNKNOWN, clicks), 'correctObliquePose', 404);
  });

  it('search again: off → 409, not measured → 409, otherwise 202 (a failed search keeps the photos)', async () => {
    t = await buildTestApp();
    let cookie = await loginCookie(t.app, STAFF);
    const off = await t.app.inject({ method: 'POST', url: url(PILLIROO), headers: { cookie } });
    expectMatchesContract(off, 'refreshObliquePhotos', 409);
    expect(off.json<{ code: string }>().code).toBe('OBLIQUE_DISABLED');
    await t.app.close();

    // Fotoladu at an address that refuses at once: the inline job fails and logs
    const storage = createMemoryPhotoStorage();
    t = await buildTestApp(
      { OBLIQUE_PHOTOS: '1', OBLIQUE_BASE_URL: 'http://127.0.0.1:9', WORKER_INLINE: 'true' },
      undefined,
      { photoStorage: storage },
    );
    await seed(storage);
    cookie = await loginCookie(t.app, STAFF);
    const queued = await t.app.inject({ method: 'POST', url: url(QUEUED), headers: { cookie } });
    expectMatchesContract(queued, 'refreshObliquePhotos', 409);
    expect(queued.json<{ code: string }>().code).toBe('NO_MEASUREMENT');
    expectMatchesContract(
      await t.app.inject({ method: 'POST', url: url(PILLIROO), headers: { cookie } }),
      'refreshObliquePhotos',
      202,
    );
    await t.app.close(); // waits for the inline job
    t = undefined;
    expect(await db.obliquePhoto.count({ where: { requestId: PILLIROO } })).toBe(2);
  });
});

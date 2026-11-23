// AI-2 / CC-7: customer photos against the seeded database: the public upload with its limits, the
// admin list and image, what the AI agent gets, AI_REFINEMENT=auto after an upload, and retention.
// Photos go to an in-memory storage.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import type {
  PublicRoofRequest,
  RoofPhotoList,
  RoofPhotoUploadResult,
  RoofRefinement,
  RoofRefinementList,
} from '@roofit/contracts';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { DbConnection } from '../../src/db';
import { purgeExpiredPhotos } from '../../src/modules/photos/service';
import { createMemoryPhotoStorage, photoKey } from '../../src/storage/photo-storage';
import { buildTestApp, type TestApp } from '../helpers/app';
import { createTestStaff, loginCookie } from '../helpers/auth';
import { expectMatchesContract } from '../helpers/contract';
import { createTestDb } from '../helpers/db';
import { fakeImagery, fakeSessions, zoomThenSubmit } from '../helpers/fake-agent';

const STAFF = 'admin-photos@auth.test';
const PILLIROO = '435acb8b-8214-424d-a053-dd3ddaf5fb43'; // measured, with a current layout
const QUEUED = '3f30e55c-9687-414a-8618-4349822445d7'; // no measurement yet
const UNKNOWN_PHOTO = '00000000-0000-4000-8000-000000000000';
const AI_ENV = {
  WORKER_INLINE: 'true',
  AI_REFINEMENT: 'manual',
  ANTHROPIC_API_KEY: 'sk-test-not-used',
  AI_AGENT_ID: 'agent_test',
  AI_ENVIRONMENT_ID: 'env_test',
};
const SUBMISSION = {
  summary: 'Kliendi foto 1: korsten on olemas.',
  confidence: 0.7,
  obstacles: [],
  facetFindings: [],
};

const require = createRequire(import.meta.url);
const tokens = JSON.parse(
  readFileSync(require.resolve('@roofit/contracts/fixtures/request-tokens.json'), 'utf8'),
) as Record<string, string>;

/** A 3000×2000 JPEG with a GPS position and a camera name in its EXIF. */
async function gpsPhoto(color = '#7a5'): Promise<Buffer> {
  return sharp({ create: { width: 3000, height: 2000, channels: 3, background: color } })
    .withExif({ IFD0: { Make: 'TestPhone' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '58/1 21/1 0/1' } })
    .jpeg()
    .toBuffer();
}

type Part = { name: string; value: string } | { name: string; file: Buffer; filename: string; type: string };

function multipart(parts: Part[]): { payload: Buffer; headers: Record<string, string> } {
  const boundary = '----roofit-test-boundary';
  const chunks: Buffer[] = [];
  for (const p of parts) {
    chunks.push(Buffer.from(`--${boundary}\r\n`));
    if ('value' in p) {
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${p.name}"\r\n\r\n${p.value}\r\n`));
    } else {
      chunks.push(
        Buffer.from(
          `Content-Disposition: form-data; name="${p.name}"; filename="${p.filename}"\r\nContent-Type: ${p.type}\r\n\r\n`,
        ),
        p.file,
        Buffer.from('\r\n'),
      );
    }
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(chunks),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

const photo = (file: Buffer, type = 'image/jpeg'): Part => ({
  name: 'photos',
  file,
  filename: 'katus.jpg',
  type,
});
const consent: Part = { name: 'consent', value: 'true' };

let db: DbConnection;
let staffId: string;
beforeAll(async () => {
  db = createTestDb();
  staffId = (await createTestStaff(db, STAFF)).id;
});
afterAll(async () => {
  await db.user.delete({ where: { id: staffId } });
  await db.$disconnect();
});

let t: TestApp | undefined;
afterEach(async () => {
  await t?.app.close();
  t = undefined;
  await db.roofRefinement.deleteMany({ where: { requestId: { in: [PILLIROO, QUEUED] } } });
  await db.roofPhoto.deleteMany({ where: { requestId: { in: [PILLIROO, QUEUED] } } });
});

// every call from its own address, so only the rate-limit test meets the limit (10 per address and hour)
let nextIp = 0;
const upload = (parts: Part[], opts: { id?: string; token?: string; ip?: string } = {}) => {
  const id = opts.id ?? PILLIROO;
  const { payload, headers } = multipart(parts);
  return t!.app.inject({
    method: 'POST',
    url: `/v1/roof-requests/${id}/photos?token=${opts.token ?? tokens[id]}`,
    payload,
    headers,
    remoteAddress: opts.ip ?? `198.51.100.${(nextIp++ % 250) + 1}`,
  });
};

describe('customer photo upload (CC-7)', () => {
  it('201: stored as JPEG without EXIF, ≤ 1568 px; the status page counts them; the admin sees them', async () => {
    const storage = createMemoryPhotoStorage();
    t = await buildTestApp({}, undefined, { photoStorage: storage });

    const res = await upload([consent, photo(await gpsPhoto()), photo(await gpsPhoto('#a75'))]);
    expectMatchesContract(res, 'uploadRoofPhotos', 201);
    const body = res.json<RoofPhotoUploadResult>();
    expect(body).toMatchObject({ photoCount: 2, maxPhotos: 10 });
    expect(body.items).toHaveLength(2);

    const rows = await db.roofPhoto.findMany({
      where: { requestId: PILLIROO },
      // Same tie-break as the API: both photos can share a createdAt.
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.storageKey).toBe(photoKey(PILLIROO, row.id));
      const stored = storage.files.get(row.storageKey)!;
      const meta = await sharp(stored).metadata();
      expect([meta.format, meta.width, meta.height, meta.exif]).toEqual(['jpeg', 1568, 1045, undefined]);
      expect(stored.includes(Buffer.from('TestPhone'))).toBe(false);
      expect(row.sizeBytes).toBe(stored.length);
    }
    // retention: RETENTION_MONTHS (24) after the request was made
    const request = await db.roofRequest.findUniqueOrThrow({ where: { id: PILLIROO } });
    const expires = new Date(request.createdAt);
    expires.setUTCMonth(expires.getUTCMonth() + 24);
    expect(rows[0]!.expiresAt.toISOString()).toBe(expires.toISOString());

    const status = await t.app.inject({
      method: 'GET',
      url: `/v1/roof-requests/${PILLIROO}?token=${tokens[PILLIROO]}`,
    });
    expectMatchesContract(status, 'getRoofRequestPublic', 200);
    expect(status.json<PublicRoofRequest>().photoCount).toBe(2);

    const cookie = await loginCookie(t.app, STAFF);
    const listRes = await t.app.inject({
      method: 'GET',
      url: `/v1/admin/roof-requests/${PILLIROO}/photos`,
      headers: { cookie },
    });
    expectMatchesContract(listRes, 'listRoofPhotos', 200);
    const list = listRes.json<RoofPhotoList>().items;
    expect(list.map((p) => p.id)).toEqual(rows.map((r) => r.id));
    expect(list[0]).toMatchObject({ widthPx: 1568, heightPx: 1045 });

    const image = await t.app.inject({
      method: 'GET',
      url: `/v1/admin/roof-requests/${PILLIROO}/photos/${list[0]!.id}`,
      headers: { cookie },
    });
    expect(image.statusCode).toBe(200);
    expect(image.headers['content-type']).toBe('image/jpeg');
    expect(image.rawPayload.equals(storage.files.get(rows[0]!.storageKey)!)).toBe(true);

    for (const url of [
      `/v1/admin/roof-requests/${PILLIROO}/photos`,
      `/v1/admin/roof-requests/${PILLIROO}/photos/${list[0]!.id}`,
    ]) {
      expect((await t.app.inject({ method: 'GET', url })).statusCode).toBe(401);
    }
    const missing = await t.app.inject({
      method: 'GET',
      url: `/v1/admin/roof-requests/${PILLIROO}/photos/${UNKNOWN_PHOTO}`,
      headers: { cookie },
    });
    expectMatchesContract(missing, 'getRoofPhotoContent', 404);
    // a photo id of another request is not found either
    const other = await t.app.inject({
      method: 'GET',
      url: `/v1/admin/roof-requests/${QUEUED}/photos/${list[0]!.id}`,
      headers: { cookie },
    });
    expect(other.statusCode).toBe(404);
  });

  it('404 wrong token, 422 without consent or photo, 415 not a photo, 413 too large, 409 over 10; nothing stored', async () => {
    const storage = createMemoryPhotoStorage();
    t = await buildTestApp({}, undefined, { photoStorage: storage });
    const jpeg = await gpsPhoto();

    expectMatchesContract(
      await upload([consent, photo(jpeg)], { token: 'wrong-token-000000000000' }),
      'uploadRoofPhotos',
      404,
    );

    const noConsent = await upload([photo(jpeg)]);
    expectMatchesContract(noConsent, 'uploadRoofPhotos', 422);
    expect(noConsent.json().errors).toEqual([{ field: 'consent', message: expect.any(String) }]);
    const falseConsent = await upload([{ name: 'consent', value: 'false' }, photo(jpeg)]);
    expect(falseConsent.statusCode).toBe(422);
    const noPhoto = await upload([consent]);
    expectMatchesContract(noPhoto, 'uploadRoofPhotos', 422);
    expect(noPhoto.json().errors[0].field).toBe('photos');
    const json = await t.app.inject({
      method: 'POST',
      url: `/v1/roof-requests/${PILLIROO}/photos?token=${tokens[PILLIROO]}`,
      payload: { consent: true },
    });
    expect(json.statusCode).toBe(422);

    const svg = await upload([
      consent,
      photo(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/jpeg'),
    ]);
    expectMatchesContract(svg, 'uploadRoofPhotos', 415);
    expect(svg.json()).toMatchObject({ code: 'PHOTO_TYPE_UNSUPPORTED' });

    const big = await upload([consent, photo(Buffer.concat([jpeg, Buffer.alloc(10 * 1024 * 1024)]))]);
    expectMatchesContract(big, 'uploadRoofPhotos', 413);
    expect(big.json()).toMatchObject({ code: 'PHOTO_TOO_LARGE' });
    const eleven = await upload([consent, ...Array.from({ length: 11 }, () => photo(jpeg))]);
    expect(eleven.statusCode).toBe(413);

    expect(await db.roofPhoto.count({ where: { requestId: PILLIROO } })).toBe(0);
    expect(storage.files.size).toBe(0);

    expect((await upload([consent, ...Array.from({ length: 9 }, () => photo(jpeg))])).statusCode).toBe(201);
    const over = await upload([consent, photo(jpeg), photo(jpeg)]);
    expectMatchesContract(over, 'uploadRoofPhotos', 409);
    expect(over.json()).toMatchObject({ code: 'PHOTO_LIMIT_REACHED' });
    expect((await upload([consent, photo(jpeg)])).json<RoofPhotoUploadResult>().photoCount).toBe(10);
    expect(storage.files.size).toBe(10);
  });

  it('429 after 10 uploads from one address within an hour (wrong tokens count too)', async () => {
    t = await buildTestApp({}, undefined, { photoStorage: createMemoryPhotoStorage() });
    for (let i = 0; i < 10; i++) {
      expect(
        (await upload([consent], { token: 'wrong-token-000000000000', ip: '203.0.113.9' })).statusCode,
      ).toBe(404);
    }
    const limited = await upload([consent, photo(await gpsPhoto())], { ip: '203.0.113.9' });
    expectMatchesContract(limited, 'uploadRoofPhotos', 429);
    expect(limited.headers['retry-after']).toBeDefined();
    expect((await upload([consent, photo(await gpsPhoto())], { ip: '203.0.113.10' })).statusCode).toBe(201);
  });
});

describe('the AI agent and customer photos (CC-7)', () => {
  it('a refinement shows the agent the newest four photos (pixels only) and stores their ids', async () => {
    const storage = createMemoryPhotoStorage();
    const sessions = fakeSessions(zoomThenSubmit(SUBMISSION));
    t = await buildTestApp(AI_ENV, undefined, {
      refiner: { sessions, imagery: fakeImagery() },
      photoStorage: storage,
    });
    for (const color of ['#111', '#222', '#333', '#444', '#555']) {
      expect((await upload([consent, photo(await gpsPhoto(color))])).statusCode).toBe(201);
    }
    const photos = await db.roofPhoto.findMany({
      where: { requestId: PILLIROO },
      orderBy: { createdAt: 'desc' },
    });
    const cookie = await loginCookie(t.app, STAFF);
    const started = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/roof-requests/${PILLIROO}/refinements`,
      headers: { cookie },
    });
    expect(started.statusCode).toBe(202);

    let done: RoofRefinement | undefined;
    await vi.waitFor(
      async () => {
        const r = await t!.app.inject({
          method: 'GET',
          url: `/v1/admin/roof-requests/${PILLIROO}/refinements`,
          headers: { cookie },
        });
        expectMatchesContract(r, 'listRoofRefinements', 200);
        done = r.json<RoofRefinementList>().items[0];
        expect(done?.status).toBe('completed');
      },
      { timeout: 10_000, interval: 100 },
    );
    expect(done!.photoIds).toEqual(photos.slice(0, 4).map((p) => p.id));

    const kickoff = sessions.sent[0] as {
      content: { type: string; text?: string; source?: { data: string } }[];
    };
    const images = kickoff.content.filter((c) => c.type === 'image');
    expect(images).toHaveLength(3 + 4); // orthophoto, overlay, height map (AI-1.1), four photos
    // the customer photos are exactly the stored, metadata-free JPEGs
    expect(
      Buffer.from(images[3]!.source!.data, 'base64').equals(storage.files.get(photos[0]!.storageKey)!),
    ).toBe(true);
    expect(JSON.stringify(sessions.sent)).not.toMatch(/Pilliroo|Tammiste|@|TestPhone/);
  });

  it('AI_REFINEMENT=auto: an upload queues a refinement once the measurement is ready, not before', async () => {
    const sessions = fakeSessions(zoomThenSubmit(SUBMISSION));
    t = await buildTestApp({ ...AI_ENV, AI_REFINEMENT: 'auto' }, undefined, {
      refiner: { sessions, imagery: fakeImagery() },
      photoStorage: createMemoryPhotoStorage(),
    });
    expect((await upload([consent, photo(await gpsPhoto())], { id: QUEUED })).statusCode).toBe(201);
    expect((await upload([consent, photo(await gpsPhoto())])).statusCode).toBe(201);
    await vi.waitFor(
      async () => {
        const rows = await db.roofRefinement.findMany({ where: { requestId: PILLIROO } });
        expect(rows.map((r) => r.status)).toEqual(['completed']);
        expect(rows[0]!.photoIds).toHaveLength(1);
      },
      { timeout: 10_000, interval: 100 },
    );
    // the queued request has no measurement: its refinement starts after measuring
    expect(await db.roofRefinement.count({ where: { requestId: QUEUED } })).toBe(0);
  });
});

describe('photo guide capture info (CC-10, BE-10.1)', () => {
  const wallLine = {
    type: 'LineString',
    coordinates: [
      [24.57216758894, 58.36534062441],
      [24.57238348199, 58.36547209311],
    ],
  };
  const capture = (facingDeg: number, extra: Record<string, unknown> = {}) => ({
    kind: 'wall',
    spotId: 'W1',
    walls: [wallLine],
    facingDeg,
    sideSource: 'device',
    camera: { position: [24.5723, 58.36535], accuracyM: 6, headingDeg: (facingDeg + 180) % 360 },
    ...extra,
  });
  const captures = (list: unknown[]): Part => ({
    name: 'captures',
    file: Buffer.from(JSON.stringify(list)),
    filename: 'blob',
    type: 'application/json',
  });

  it('stored per photo and returned to the admin; null and missing entries have none', async () => {
    t = await buildTestApp({}, undefined, { photoStorage: createMemoryPhotoStorage() });
    const south = capture(152, { qualityWarnings: ['dark'] });
    const res = await upload([
      consent,
      photo(await gpsPhoto()),
      photo(await gpsPhoto('#a75')),
      photo(await gpsPhoto('#57a')),
      captures([south, null]),
    ]);
    expectMatchesContract(res, 'uploadRoofPhotos', 201);

    const cookie = await loginCookie(t.app, STAFF);
    const listRes = await t.app.inject({
      method: 'GET',
      url: `/v1/admin/roof-requests/${PILLIROO}/photos`,
      headers: { cookie },
    });
    expectMatchesContract(listRes, 'listRoofPhotos', 200);
    const items = listRes.json<RoofPhotoList>().items;
    expect(items).toHaveLength(3);
    const withCapture = items.filter((p) => p.capture);
    expect(withCapture).toHaveLength(1);
    expect(withCapture[0]!.capture).toEqual(south);
  });

  it('a plain field works too; a bad entry is a 422 that names it and stores nothing', async () => {
    t = await buildTestApp({}, undefined, { photoStorage: createMemoryPhotoStorage() });
    const ok = await upload([
      consent,
      photo(await gpsPhoto()),
      { name: 'captures', value: JSON.stringify([capture(90)]) },
    ]);
    expect(ok.statusCode).toBe(201);

    const bad = await upload([
      consent,
      photo(await gpsPhoto()),
      captures([{ kind: 'wall', facingDeg: 400 }]),
    ]);
    expectMatchesContract(bad, 'uploadRoofPhotos', 422);
    expect(bad.json<{ errors: { field: string }[] }>().errors.map((e) => e.field)).toEqual([
      'captures[0].facingDeg',
    ]);
    const tooMany = await upload([consent, photo(await gpsPhoto()), captures([capture(90), capture(0)])]);
    expect(tooMany.statusCode).toBe(422);
    const tooLong = await upload([
      consent,
      photo(await gpsPhoto()),
      { name: 'captures', value: JSON.stringify([capture(90, { spotId: 'x'.repeat(70_000) })]) },
    ]);
    expect(tooLong.statusCode).toBe(422);
    expect(tooLong.json<{ errors: { field: string }[] }>().errors.map((e) => e.field)).toEqual(['captures']);
    expect(await db.roofPhoto.count({ where: { requestId: PILLIROO } })).toBe(1);
  });

  it('the agent sees as many sides as possible, each with its note and no coordinates', async () => {
    const sessions = fakeSessions(zoomThenSubmit(SUBMISSION));
    t = await buildTestApp(AI_ENV, undefined, {
      refiner: { sessions, imagery: fakeImagery() },
      photoStorage: createMemoryPhotoStorage(),
    });
    // oldest first: north, east, then three of the south-east wall
    for (const facing of [0, 90, 152, 152, 152]) {
      const res = await upload([consent, photo(await gpsPhoto()), captures([capture(facing)])]);
      expect(res.statusCode).toBe(201);
    }
    const cookie = await loginCookie(t.app, STAFF);
    const started = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/roof-requests/${PILLIROO}/refinements`,
      headers: { cookie },
    });
    expect(started.statusCode).toBe(202);
    await vi.waitFor(
      async () => {
        const rows = await db.roofRefinement.findMany({ where: { requestId: PILLIROO } });
        expect(rows.map((r) => r.status)).toEqual(['completed']);
      },
      { timeout: 10_000, interval: 100 },
    );
    const kickoff = sessions.sent[0] as { content: { type: string; text?: string }[] };
    const notes = kickoff.content.find((c) => c.type === 'text' && c.text?.includes('photo guide'))!.text!;
    // four photos: the newest south-east one, then north and east, then the next newest
    expect(notes).toContain('kliendi foto 1: south-east wall');
    expect(notes).toMatch(/kliendi foto \d: north wall/);
    expect(notes).toMatch(/kliendi foto \d: east wall/);
    expect(notes).toContain('from the wall');
    expect(JSON.stringify(sessions.sent)).not.toMatch(/24\.57|58\.36/); // no coordinates leave the API
  });
});

describe('retention (CC-7)', () => {
  it('expired photos are deleted, file and row; current ones stay', async () => {
    const storage = createMemoryPhotoStorage();
    const now = new Date('2030-01-01T00:00:00Z');
    const rows = [
      { id: 'b0000000-0000-4000-8000-000000000001', expiresAt: new Date('2029-12-31T00:00:00Z') },
      { id: 'b0000000-0000-4000-8000-000000000002', expiresAt: new Date('2030-06-01T00:00:00Z') },
    ];
    for (const r of rows) {
      const storageKey = photoKey(PILLIROO, r.id);
      await storage.put(storageKey, Buffer.from('jpeg'));
      await db.roofPhoto.create({
        data: { ...r, requestId: PILLIROO, storageKey, widthPx: 10, heightPx: 10, sizeBytes: 4 },
      });
    }
    expect(await purgeExpiredPhotos(db, storage, now)).toBe(1);
    expect((await db.roofPhoto.findMany({ where: { requestId: PILLIROO } })).map((r) => r.id)).toEqual([
      rows[1]!.id,
    ]);
    expect([...storage.files.keys()]).toEqual([photoKey(PILLIROO, rows[1]!.id)]);
    expect(await purgeExpiredPhotos(db, storage, now)).toBe(0);
  });
});

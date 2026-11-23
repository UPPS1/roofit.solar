// Roadmap A1: finding and storing a request's oblique photos (src/oblique/find.ts), without Postgres:
// the few Prisma calls it makes are faked over an in-memory table.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { Prisma, type Db } from '../../src/db';
import { createFindObliqueHandler } from '../../src/jobs/find-oblique';
import { obliqueForAgent } from '../../src/oblique/agent';
import {
  CROPS_PER_REQUEST,
  filesOf,
  findObliquePhotos,
  modelYearOf,
  PREVIEWS_PER_REQUEST,
  purgeExpiredObliquePhotos,
  type StoredCrop,
  type StoredWall,
} from '../../src/oblique/find';
import { ObliqueError, parseFotoladuList, tilePlan, type ObliqueClient } from '../../src/providers/oblique';
import { createMemoryPhotoStorage } from '../../src/storage/photo-storage';

const require = createRequire(import.meta.url);
const measurement = JSON.parse(
  readFileSync(require.resolve('@roofit/contracts/fixtures/measurements/pilliroo-11.json'), 'utf8'),
) as { facets: unknown; edges: unknown };
const photos = parseFotoladuList(
  readFileSync(new URL('../../test-data/oblique/pilliroo-11.html', import.meta.url)).toString('latin1'),
);
const requestId = '11111111-1111-4111-8111-111111111111';
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 1]);

type Row = Record<string, unknown> & {
  id: string;
  requestId: string;
  storageKey: string | null;
  fetchedAt: Date;
  expiresAt: Date;
};

function fakeDb(opts: { measured?: boolean; alsYear?: string | null; failWrite?: boolean } = {}) {
  let rows: Row[] = [];
  const db = {
    roofRequest: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id !== requestId
          ? null
          : {
              id: requestId,
              buildingId: 'ehr-1',
              createdAt: new Date('2026-11-01T00:00:00Z'),
              measurements:
                opts.measured === false ? [] : [{ facets: measurement.facets, edges: measurement.edges }],
            },
    },
    lod2Building: {
      findUnique: async () =>
        opts.alsYear === undefined ? { alsYear: '2020 madal' } : { alsYear: opts.alsYear },
    },
    obliquePhoto: {
      findMany: async ({ where }: { where: { requestId?: string; expiresAt?: { lte: Date } } }) =>
        rows.filter(
          (r) =>
            (where.requestId === undefined || r.requestId === where.requestId) &&
            (where.expiresAt === undefined || r.expiresAt <= where.expiresAt.lte),
        ),
      deleteMany: async ({ where }: { where: { requestId?: string; id?: { in: string[] } } }) => {
        rows = rows.filter((r) =>
          where.requestId !== undefined ? r.requestId !== where.requestId : !where.id!.in.includes(r.id),
        );
        return { count: 0 };
      },
      createMany: async ({ data }: { data: Row[] }) => {
        if (opts.failWrite) throw new Error('Unique constraint failed on (requestId, sourceId)');
        // the database reads Prisma.DbNull back as null
        rows.push(...data.map((r) => ({ ...r, crop: r.crop === Prisma.DbNull ? null : r.crop })));
        return { count: data.length };
      },
    },
  };
  return { db: db as unknown as Db, rows: () => rows };
}

const tiles = new Map<string, Promise<Buffer>>();
/** A grey deep-zoom tile with the overlap a real one has (4 px on the sides that have a neighbour). */
const tileOf = (col: number, row: number) => {
  const width = 256 + (col > 0 ? 4 : 0) + 4;
  const height = 256 + (row > 0 ? 4 : 0) + 4;
  const key = `${width}x${height}`;
  if (!tiles.has(key)) {
    tiles.set(
      key,
      sharp({ create: { width, height, channels: 3, background: '#808080' } })
        .jpeg()
        .toBuffer(),
    );
  }
  return tiles.get(key)!;
};

function fakeClient(opts: { failPreview?: ObliqueError; failList?: ObliqueError } = {}) {
  const calls = { list: 0, preview: 0, tile: 0 };
  const client: ObliqueClient = {
    list: async () => {
      calls.list += 1;
      if (opts.failList) throw opts.failList;
      return photos;
    },
    preview: async () => {
      calls.preview += 1;
      if (opts.failPreview && calls.preview === 2) throw opts.failPreview;
      return jpeg;
    },
    tile: async (_image, _level, col, row) => {
      calls.tile += 1;
      return tileOf(col, row);
    },
  };
  return { client, calls };
}

const now = () => new Date('2026-11-23T12:00:00Z');

describe('findObliquePhotos (A1)', () => {
  it('stores the photos that show a wall, previews of the best ones, and reuses them for 30 days', async () => {
    const { db, rows } = fakeDb();
    const { client, calls } = fakeClient();
    const storage = createMemoryPhotoStorage();
    const deps = { db, client, storage, retentionMonths: 24, now };

    const first = await findObliquePhotos(deps, requestId);
    expect(first.cached).toBe(false);
    expect(first.listed).toBe(photos.length);
    expect(first.walls.length).toBeGreaterThan(3);
    for (const wall of first.walls) expect(wall.candidates.length).toBeGreaterThan(0);

    const stored = rows();
    const withPreview = stored.filter((r) => r.storageKey !== null);
    expect(withPreview.length).toBe(calls.preview);
    expect(withPreview.length).toBeLessThanOrEqual(PREVIEWS_PER_REQUEST);
    const withCrop = stored.filter((r) => r.crop !== null);
    expect(storage.files.size).toBe(withPreview.length + withCrop.length);
    // every wall's best photo has a preview
    for (const wall of first.walls) expect(wall.candidates[0]!.preview).toBe(true);
    // the row keeps what A2/A3 need, and expires with the request
    const row = stored[0]!;
    expect(row).toMatchObject({ requestId, widthPx: 7952, heightPx: 5304, fetchedAt: now() });
    expect((row.expiresAt as Date).toISOString()).toBe('2028-11-01T00:00:00.000Z');
    expect(Object.keys(row.groundCorners as object).sort()).toEqual([
      'bottomLeft',
      'bottomRight',
      'topLeft',
      'topRight',
    ]);
    const wall = (row.walls as StoredWall[])[0]!;
    expect(wall.foot).toHaveLength(2);

    const again = await findObliquePhotos(deps, requestId);
    expect(again.cached).toBe(true);
    expect(calls.list).toBe(1);
    expect(again.walls.map((w) => w.wallId).sort()).toEqual(first.walls.map((w) => w.wallId).sort());
    expect(
      again.walls.find((w) => w.wallId === first.walls[0]!.wallId)!.candidates.map((c) => c.sourceId),
    ).toEqual(first.walls[0]!.candidates.map((c) => c.sourceId));
  });

  it('--force asks again and replaces the rows and previews', async () => {
    const { db, rows } = fakeDb();
    const { client, calls } = fakeClient();
    const storage = createMemoryPhotoStorage();
    const deps = { db, client, storage, retentionMonths: 24, now };
    await findObliquePhotos(deps, requestId);
    const oldKeys = new Set(rows().flatMap(filesOf));
    await findObliquePhotos(deps, requestId, { force: true });
    expect(calls.list).toBe(2);
    // previews and house crops
    const newKeys = rows().flatMap(filesOf);
    expect(newKeys.length).toBeGreaterThan(PREVIEWS_PER_REQUEST);
    expect(newKeys.some((k) => oldKeys.has(k))).toBe(false);
    expect([...storage.files.keys()].sort()).toEqual([...newKeys].sort());
  });

  it('a building model newer than the photos marks them', async () => {
    const { db } = fakeDb({ alsYear: '2025 madal' });
    const { client } = fakeClient();
    const result = await findObliquePhotos(
      { db, client, storage: createMemoryPhotoStorage(), retentionMonths: 24, now },
      requestId,
    );
    expect(
      result.walls.every((w) => w.candidates.every((c) => c.warnings.includes('OLDER_THAN_MODEL'))),
    ).toBe(true);
    expect(modelYearOf('2020 madal')).toBe(2020);
    expect(modelYearOf(null)).toBeNull();
  });

  it('a missing preview is skipped; a changed page undoes what was written', async () => {
    const storage = createMemoryPhotoStorage();
    const down = fakeDb();
    const warnings: object[] = [];
    await findObliquePhotos(
      {
        db: down.db,
        client: fakeClient({ failPreview: new ObliqueError('OBLIQUE_UNAVAILABLE', 'timeout') }).client,
        storage,
        retentionMonths: 24,
        now,
        log: { warn: (o) => warnings.push(o) },
      },
      requestId,
    );
    expect(warnings).toHaveLength(1);
    expect(down.rows().filter((r) => r.storageKey === null).length).toBeGreaterThan(0);

    const changed = fakeDb();
    const clean = createMemoryPhotoStorage();
    await expect(
      findObliquePhotos(
        {
          db: changed.db,
          client: fakeClient({ failPreview: new ObliqueError('OBLIQUE_FORMAT_CHANGED', 'html') }).client,
          storage: clean,
          retentionMonths: 24,
          now,
        },
        requestId,
      ),
    ).rejects.toMatchObject({ code: 'OBLIQUE_FORMAT_CHANGED' });
    expect(clean.files.size).toBe(0);
    expect(changed.rows()).toEqual([]);
  });

  it('no request, not measured', async () => {
    const deps = {
      db: fakeDb().db,
      client: fakeClient().client,
      storage: createMemoryPhotoStorage(),
      retentionMonths: 24,
      now,
    };
    await expect(findObliquePhotos(deps, '22222222-2222-4222-8222-222222222222')).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      findObliquePhotos({ ...deps, db: fakeDb({ measured: false }).db }, requestId),
    ).rejects.toMatchObject({ code: 'NOT_MEASURED' });
  });

  it('retention deletes previews and rows of expired photos', async () => {
    const { db, rows } = fakeDb();
    const storage = createMemoryPhotoStorage();
    await findObliquePhotos(
      { db, client: fakeClient().client, storage, retentionMonths: 24, now },
      requestId,
    );
    expect(await purgeExpiredObliquePhotos(db, storage, new Date('2028-10-31T00:00:00Z'))).toBe(0);
    const n = await purgeExpiredObliquePhotos(db, storage, new Date('2028-11-02T00:00:00Z'));
    expect(n).toBeGreaterThan(0);
    expect(rows()).toEqual([]);
    expect(storage.files.size).toBe(0);
  });
});

describe('house crops for the AI refiner (AI-1.2)', () => {
  it('one crop per direction the camera looks, at most four, stitched from full-resolution tiles', async () => {
    const { db, rows } = fakeDb();
    const { client, calls } = fakeClient();
    const storage = createMemoryPhotoStorage();
    const result = await findObliquePhotos({ db, client, storage, retentionMonths: 24, now }, requestId);

    expect(result.crops.length).toBeGreaterThan(1);
    expect(result.crops.length).toBeLessThanOrEqual(CROPS_PER_REQUEST);
    const quarters = result.crops.map((c) => Math.round(c.viewAzimuthDeg / 90) % 4);
    expect(new Set(quarters).size).toBe(quarters.length);
    expect(calls.tile).toBeLessThanOrEqual(16 * result.crops.length);

    for (const row of rows().filter((r) => r.crop !== null)) {
      const crop = row.crop as StoredCrop;
      const file = storage.files.get(crop.storageKey)!;
      const meta = await sharp(file).metadata();
      expect(meta.format).toBe('jpeg');
      expect(meta.width).toBe(Math.round(crop.width * crop.scale));
      expect(meta.height).toBe(Math.round(crop.height * crop.scale));
      expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(1200);
      // the house is in the box: every wall foot of this photo
      for (const wall of row.walls as StoredWall[]) {
        for (const p of wall.foot) {
          expect(p.x).toBeGreaterThanOrEqual(crop.x);
          expect(p.x).toBeLessThanOrEqual(crop.x + crop.width);
          expect(p.y).toBeGreaterThanOrEqual(crop.y);
          expect(p.y).toBeLessThanOrEqual(crop.y + crop.height);
        }
      }
    }

    // the agent gets them with a note each: date, direction, scale; no address or coordinates
    const agent = await obliqueForAgent(db, storage, requestId);
    expect(agent.images).toHaveLength(result.crops.length);
    expect(agent.notes[0]).toMatch(
      /^taken \d{4}-\d{2}-\d{2} from about \d+ m\. The camera looks toward \d+°/,
    );
    expect(agent.notes[0]).toMatch(/About \d+ cm per pixel near the house\.$/);
    expect(agent.notes.join(' ')).not.toMatch(/24\.57|58\.36|Pilliroo/);
  });

  it('a photo older than the model says so; a big box is read from a coarser level', async () => {
    const { db } = fakeDb({ alsYear: '2025 madal' });
    const storage = createMemoryPhotoStorage();
    await findObliquePhotos(
      { db, client: fakeClient().client, storage, retentionMonths: 24, now },
      requestId,
    );
    const agent = await obliqueForAgent(db, storage, requestId);
    expect(agent.notes.every((n) => n.includes('Taken before the building model'))).toBe(true);

    const frame = { widthPx: 7952, heightPx: 5304 };
    // 4 × 3 tiles at full resolution
    expect(tilePlan(frame, { x: 1000, y: 1000, width: 600, height: 500 })).toMatchObject({
      level: 13,
      factor: 1,
    });
    const big = tilePlan(frame, { x: 1000, y: 1000, width: 3000, height: 2000 });
    expect(big.factor).toBeGreaterThanOrEqual(4);
    expect((big.cols[1] - big.cols[0] + 1) * (big.rows[1] - big.rows[0] + 1)).toBeLessThanOrEqual(16);
  });
});

describe('find-oblique job and parallel runs (A1.1)', () => {
  const deps = (over: { db?: Db; client?: ObliqueClient } = {}) => ({
    db: over.db ?? fakeDb().db,
    client: over.client ?? fakeClient().client,
    storage: createMemoryPhotoStorage(),
    retentionMonths: 24,
    now,
  });

  it('finds the photos, then hands the request on (AI_REFINEMENT=auto: refine)', async () => {
    const { db, rows } = fakeDb();
    const done: string[] = [];
    const job = createFindObliqueHandler({ ...deps({ db }), onDone: async (id) => void done.push(id) });
    await job({ requestId });
    expect(rows().length).toBeGreaterThan(0);
    expect(done).toEqual([requestId]);
  });

  it('Fotoladu down: retried, and after the last attempt the refinement goes on without photos', async () => {
    const down = new ObliqueError('OBLIQUE_UNAVAILABLE', 'Fotoladu answered 503');
    const done: string[] = [];
    const job = createFindObliqueHandler({
      ...deps({ client: fakeClient({ failList: down }).client }),
      onDone: async (id) => void done.push(id),
    });
    await expect(job({ requestId }, { attempt: 1, lastAttempt: false })).rejects.toBe(down);
    expect(done).toEqual([]);
    await job({ requestId }, { attempt: 3, lastAttempt: true });
    expect(done).toEqual([requestId]);

    // nothing to find (not measured, page changed): no retry, hand on at once
    const changed = createFindObliqueHandler({
      ...deps({ client: fakeClient({ failList: new ObliqueError('OBLIQUE_FORMAT_CHANGED', 'x') }).client }),
      onDone: async (id) => void done.push(id),
    });
    await changed({ requestId }, { attempt: 1, lastAttempt: false });
    const unmeasured = createFindObliqueHandler({
      ...deps({ db: fakeDb({ measured: false }).db }),
      onDone: async (id) => void done.push(id),
    });
    await unmeasured({ requestId }, { attempt: 1, lastAttempt: false });
    expect(done).toEqual([requestId, requestId, requestId]);
  });

  it('two runs at once for one request ask Fotoladu once', async () => {
    const { client, calls } = fakeClient();
    const d = deps({ client });
    const [a, b] = await Promise.all([findObliquePhotos(d, requestId), findObliquePhotos(d, requestId)]);
    expect(calls.list).toBe(1);
    expect(b).toBe(a);
  });

  it('a failed database write leaves no files behind', async () => {
    const d = deps({ db: fakeDb({ failWrite: true }).db });
    await expect(findObliquePhotos(d, requestId)).rejects.toThrow(/Unique constraint/);
    expect(d.storage.files.size).toBe(0);
  });
});

// Roadmap A1: finding and storing a request's oblique photos (src/oblique/find.ts), without Postgres:
// the few Prisma calls it makes are faked over an in-memory table.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import type { Db } from '../../src/db';
import {
  findObliquePhotos,
  modelYearOf,
  PREVIEWS_PER_REQUEST,
  purgeExpiredObliquePhotos,
  type StoredWall,
} from '../../src/oblique/find';
import { ObliqueError, parseFotoladuList, type ObliqueClient } from '../../src/providers/oblique';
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

function fakeDb(opts: { measured?: boolean; alsYear?: string | null } = {}) {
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
        rows.push(...data);
        return { count: data.length };
      },
    },
  };
  return { db: db as unknown as Db, rows: () => rows };
}

function fakeClient(opts: { failPreview?: ObliqueError } = {}) {
  const calls = { list: 0, preview: 0 };
  const client: ObliqueClient = {
    list: async () => {
      calls.list += 1;
      return photos;
    },
    preview: async () => {
      calls.preview += 1;
      if (opts.failPreview && calls.preview === 2) throw opts.failPreview;
      return jpeg;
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
    expect(storage.files.size).toBe(withPreview.length);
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
    const oldKeys = new Set(
      rows()
        .map((r) => r.storageKey)
        .filter(Boolean),
    );
    await findObliquePhotos(deps, requestId, { force: true });
    expect(calls.list).toBe(2);
    const newKeys = rows()
      .map((r) => r.storageKey)
      .filter(Boolean) as string[];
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

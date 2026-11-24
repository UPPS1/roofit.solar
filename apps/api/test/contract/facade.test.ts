// CC-12: the facade routes as contract operations, against the seeded database. The reading itself
// needs the AI (not here); a saved reading is written with the store the routes use.
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { FacadeAppearance } from '@roofit/contracts';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { DbConnection } from '../../src/db';
import { facadeStore } from '../../src/facade/store';
import type { FacadeAppearance as StoredFacade } from '../../src/facade/types';
import { createMemoryPhotoStorage } from '../../src/storage/photo-storage';
import { buildTestApp, type TestApp } from '../helpers/app';
import { createTestStaff, loginCookie } from '../helpers/auth';
import { expectMatchesContract } from '../helpers/contract';
import { createTestDb } from '../helpers/db';

const STAFF = 'admin-facade@auth.test';
const PILLIROO = '435acb8b-8214-424d-a053-dd3ddaf5fb43'; // measured, no photos in the seed
const QUEUED = '3f30e55c-9687-414a-8618-4349822445d7';

const require = createRequire(import.meta.url);
const tokens = JSON.parse(
  readFileSync(require.resolve('@roofit/contracts/fixtures/request-tokens.json'), 'utf8'),
) as Record<string, string>;
const reading = JSON.parse(
  readFileSync(require.resolve('@roofit/contracts/fixtures/facades/pilliroo-11.json'), 'utf8'),
) as FacadeAppearance;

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
  if (t) await rm(join(t.app.config.photoStorageDir, 'facade', `${PILLIROO}.json`), { force: true });
  await t?.app.close();
  t = undefined;
});

describe('facade reading (CC-12)', () => {
  it('staff: 401 without a session, 404 NO_FACADE before a reading, the saved reading after', async () => {
    t = await buildTestApp({}, undefined, { photoStorage: createMemoryPhotoStorage() });
    const url = `/v1/admin/roof-requests/${PILLIROO}/facade`;
    expectMatchesContract(await t.app.inject({ method: 'GET', url }), 'getFacade', 401);
    const cookie = await loginCookie(t.app, STAFF);
    const none = await t.app.inject({ method: 'GET', url, headers: { cookie } });
    expectMatchesContract(none, 'getFacade', 404);
    expect(none.json<{ code: string }>().code).toBe('NO_FACADE');

    await facadeStore(t.app.config.photoStorageDir).save(PILLIROO, reading as StoredFacade);
    const saved = await t.app.inject({ method: 'GET', url, headers: { cookie } });
    expectMatchesContract(saved, 'getFacade', 200);
    expect(saved.json<FacadeAppearance>().walls.map((w) => w.id)).toEqual(['SE-1', 'SW-4']);
  });

  it('staff read: nothing to read without photos or oblique crops; not measured is a conflict', async () => {
    t = await buildTestApp({}, undefined, { photoStorage: createMemoryPhotoStorage() });
    const cookie = await loginCookie(t.app, STAFF);
    const noPhotos = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/roof-requests/${PILLIROO}/facade`,
      headers: { cookie },
    });
    expectMatchesContract(noPhotos, 'readFacade', 409);
    expect(noPhotos.json<{ code: string }>().code).toBe('NO_PHOTOS');
    const queued = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/roof-requests/${QUEUED}/facade`,
      headers: { cookie },
    });
    expectMatchesContract(queued, 'readFacade', 409);
    expect(queued.json<{ code: string }>().code).toBe('NOT_MEASURED');
  });

  it('customer: the token decides; the saved reading matches the contract', async () => {
    t = await buildTestApp({}, undefined, { photoStorage: createMemoryPhotoStorage() });
    const url = `/v1/roof-requests/${PILLIROO}/facade?token=${tokens[PILLIROO]}`;
    expectMatchesContract(await t.app.inject({ method: 'GET', url }), 'getFacadePublic', 404);
    await facadeStore(t.app.config.photoStorageDir).save(PILLIROO, reading as StoredFacade);
    expectMatchesContract(await t.app.inject({ method: 'GET', url }), 'getFacadePublic', 200);
    expectMatchesContract(
      await t.app.inject({
        method: 'GET',
        url: `/v1/roof-requests/${PILLIROO}/facade?token=${'x'.repeat(24)}`,
      }),
      'getFacadePublic',
      404,
    );
    const read = await t.app.inject({ method: 'POST', url });
    expectMatchesContract(read, 'readFacadePublic', 409);
    expect(read.json<{ code: string }>().code).toBe('NO_PHOTOS');
  });
});

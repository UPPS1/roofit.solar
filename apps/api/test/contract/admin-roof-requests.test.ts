// BE-7.3: GET and PATCH /v1/admin/roof-requests/{id} against the seeded database.
import type { RoofRequestDetail } from '@roofit/contracts';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Prisma, type DbConnection } from '../../src/db';
import { buildTestApp, type TestApp } from '../helpers/app';
import { createTestStaff, loginCookie } from '../helpers/auth';
import { expectMatchesContract } from '../helpers/contract';
import { createTestDb } from '../helpers/db';

const STAFF = 'admin-detail@auth.test';
// seeded requests (packages/contracts/fixtures/requests)
const PILLIROO = '435acb8b-8214-424d-a053-dd3ddaf5fb43'; // measured, with a current layout
const QUEUED = '3f30e55c-9687-414a-8618-4349822445d7'; // no measurement yet
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

let db: DbConnection;
let staffId: string;
let seeded: { salesStatus: string; internalNotes: string | null; updatedById: string | null };
beforeAll(async () => {
  db = createTestDb();
  staffId = (await createTestStaff(db, STAFF)).id;
  const row = await db.roofRequest.findUniqueOrThrow({ where: { id: PILLIROO } });
  seeded = { salesStatus: row.salesStatus, internalNotes: row.internalNotes, updatedById: row.updatedById };
});
afterAll(async () => {
  await db.user.delete({ where: { id: staffId } });
  await db.$disconnect();
});

let t: TestApp | undefined;
afterEach(async () => {
  await t?.app.close();
  t = undefined;
  // PATCH commits: put the seeded request back as it was
  await db.roofRequest.update({
    where: { id: PILLIROO },
    data: {
      salesStatus: seeded.salesStatus as never,
      internalNotes: seeded.internalNotes,
      updatedById: seeded.updatedById,
    },
  });
});

const app = async () => (t = await buildTestApp());
const get = (id: string, cookie?: string) =>
  t!.app.inject({ method: 'GET', url: `/v1/admin/roof-requests/${id}`, headers: cookie ? { cookie } : {} });
const patch = (id: string, body: unknown, cookie?: string) =>
  t!.app.inject({
    method: 'PATCH',
    url: `/v1/admin/roof-requests/${id}`,
    payload: body as object,
    headers: cookie ? { cookie } : {},
  });

describe('GET /v1/admin/roof-requests/{id} (BE-7.3)', () => {
  it('200: full detail with the measurement and the current layout', async () => {
    await app();
    const res = await get(PILLIROO, await loginCookie(t!.app, STAFF));
    expectMatchesContract(res, 'getRoofRequest', 200);
    const body = res.json<RoofRequestDetail>();
    expect(body.id).toBe(PILLIROO);
    expect(body.measurementStatus).toBe('measured');
    expect(body.measurement?.facets.length).toBeGreaterThan(0);
    expect(body.layout?.totals.panelCount).toBeGreaterThan(0);
    expect(body.contact.email).toBeTruthy();
  });

  it('200: a request that is not measured yet has no measurement or layout', async () => {
    await app();
    const res = await get(QUEUED, await loginCookie(t!.app, STAFF));
    expectMatchesContract(res, 'getRoofRequest', 200);
    expect(res.json<RoofRequestDetail>()).toMatchObject({ measurement: null, layout: null });
  });

  it('401 without a session', async () => {
    await app();
    const res = await get(PILLIROO);
    expectMatchesContract(res, 'getRoofRequest', 401);
  });

  it('404 for an unknown id', async () => {
    await app();
    const res = await get(UNKNOWN, await loginCookie(t!.app, STAFF));
    expectMatchesContract(res, 'getRoofRequest', 404);
  });
});

describe('PATCH /v1/admin/roof-requests/{id} (BE-7.3)', () => {
  it('200: updates sales status and notes and records who edited', async () => {
    await app();
    const cookie = await loginCookie(t!.app, STAFF);
    const res = await patch(
      PILLIROO,
      { salesStatus: 'quoted', internalNotes: 'Pakkumine saadetud 21.11.' },
      cookie,
    );
    expectMatchesContract(res, 'updateRoofRequest', 200);
    expect(res.json<RoofRequestDetail>()).toMatchObject({
      salesStatus: 'quoted',
      internalNotes: 'Pakkumine saadetud 21.11.',
    });
    const row = await db.roofRequest.findUniqueOrThrow({ where: { id: PILLIROO } });
    expect(row.updatedById).toBe(staffId);
    // the measurement and layout are still there
    expect(res.json<RoofRequestDetail>().layout).not.toBeNull();
  });

  it('a field left out stays; null clears the notes', async () => {
    await app();
    const cookie = await loginCookie(t!.app, STAFF);
    await patch(PILLIROO, { salesStatus: 'in_progress', internalNotes: 'helistada' }, cookie);

    const onlyNotes = await patch(PILLIROO, { internalNotes: null }, cookie);
    expectMatchesContract(onlyNotes, 'updateRoofRequest', 200);
    expect(onlyNotes.json<RoofRequestDetail>()).toMatchObject({
      salesStatus: 'in_progress',
      internalNotes: null,
    });
  });

  it('401 without a session', async () => {
    await app();
    const res = await patch(PILLIROO, { salesStatus: 'quoted' });
    expectMatchesContract(res, 'updateRoofRequest', 401);
  });

  it('404 for an unknown id', async () => {
    await app();
    const res = await patch(UNKNOWN, { salesStatus: 'quoted' }, await loginCookie(t!.app, STAFF));
    expectMatchesContract(res, 'updateRoofRequest', 404);
  });

  it.each([
    ['an empty body', {}],
    ['an unknown sales status', { salesStatus: 'won' }],
    ['notes over 5000 characters', { internalNotes: 'x'.repeat(5001) }],
  ])('422 for %s, and nothing changes', async (_name, body) => {
    await app();
    const res = await patch(PILLIROO, body, await loginCookie(t!.app, STAFF));
    expectMatchesContract(res, 'updateRoofRequest', 422);
    const row = await db.roofRequest.findUniqueOrThrow({ where: { id: PILLIROO } });
    expect(row.salesStatus).toBe(seeded.salesStatus);
  });
});

describe('POST /v1/admin/roof-requests/{id}/remeasure', () => {
  const remeasure = (id: string, cookie?: string) =>
    t!.app.inject({
      method: 'POST',
      url: `/v1/admin/roof-requests/${id}/remeasure`,
      headers: cookie ? { cookie } : {},
    });
  const restore = () =>
    db.roofRequest.update({
      where: { id: PILLIROO },
      data: { measurementStatus: 'measured', measurementError: Prisma.DbNull },
    });

  it('202: a measured request goes back to the queue, its measurements stay', async () => {
    await app();
    const before = await db.roofMeasurement.count({ where: { requestId: PILLIROO } });
    try {
      const res = await remeasure(PILLIROO, await loginCookie(t!.app, STAFF));
      expectMatchesContract(res, 'remeasureRoofRequest', 202);
      expect(res.json()).toEqual({ measurementStatus: 'queued' });
      const row = await db.roofRequest.findUniqueOrThrow({ where: { id: PILLIROO } });
      expect(row.measurementStatus).toBe('queued');
      expect(await db.roofMeasurement.count({ where: { requestId: PILLIROO } })).toBe(before);
    } finally {
      await restore();
    }
  });

  it('409 while the roof is being measured already', async () => {
    await app();
    const res = await remeasure(QUEUED, await loginCookie(t!.app, STAFF));
    expectMatchesContract(res, 'remeasureRoofRequest', 409);
    expect(res.json()).toMatchObject({ code: 'MEASUREMENT_IN_PROGRESS' });
  });

  it('404 for an unknown id and 401 without a session', async () => {
    await app();
    expectMatchesContract(
      await remeasure(UNKNOWN, await loginCookie(t!.app, STAFF)),
      'remeasureRoofRequest',
      404,
    );
    expectMatchesContract(await remeasure(PILLIROO), 'remeasureRoofRequest', 401);
  });
});

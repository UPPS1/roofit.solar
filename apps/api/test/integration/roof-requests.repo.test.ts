// BE-2.3: the repositories query the real database and their rows map to contract DTOs.
// The database is the isolated test database (test/helpers/db.ts); writes are rolled back.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DbConnection } from '../../src/db';
import { createAuthRepo } from '../../src/modules/auth/repo';
import { toStaffUser } from '../../src/modules/auth/mapper';
import { createProductRepo } from '../../src/modules/products/repo';
import { toProduct } from '../../src/modules/products/mapper';
import { createRoofRequestRepo, hashToken } from '../../src/modules/roof-requests/repo';
import { toDetail, toListItem, toPublic } from '../../src/modules/roof-requests/mapper';
import { createTestDb, withRollback } from '../helpers/db';
import { expectMatchesSchema } from '../helpers/contract';

// seeded fixtures (packages/contracts/fixtures)
const MEASURED = {
  id: 'a30fb243-634f-4075-a89c-a51d45769ce1',
  token: 'fixture-token-measured-gable-10x8-30',
};
const QUEUED = { id: '3f30e55c-9687-414a-8618-4349822445d7', token: 'fixture-token-queued0000' };

let db: DbConnection;

beforeAll(() => {
  db = createTestDb();
});
afterAll(async () => {
  await db.$disconnect();
});

describe('roof request repository and mappers (BE-2.3)', () => {
  it('maps a measured request to RoofRequestDetail', async () => {
    const row = await createRoofRequestRepo(db).findById(MEASURED.id);
    expect(row).not.toBeNull();

    const detail = toDetail(row!);
    expectMatchesSchema(detail, 'RoofRequestDetail');
    expect(detail.id).toBe(MEASURED.id);
    expect(detail.measurementStatus).toBe('measured');
    expect(detail.measurement).not.toBeNull();
    expect(detail.layout).not.toBeNull();
    // dates come out as RFC 3339 in UTC, not as Date objects
    expect(detail.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
  });

  it('maps a request without a measurement to RoofRequestDetail with nulls', async () => {
    const row = await createRoofRequestRepo(db).findById(QUEUED.id);
    const detail = toDetail(row!);

    expectMatchesSchema(detail, 'RoofRequestDetail');
    expect(detail.measurementStatus).toBe('queued');
    expect(detail.measurement).toBeNull();
    expect(detail.layout).toBeNull();
  });

  it('maps every seeded request to a valid DTO in all three shapes', async () => {
    const { items, total } = await createRoofRequestRepo(db).list({ pageSize: 100 });
    expect(total).toBe(10);

    for (const row of items) {
      expectMatchesSchema(toDetail(row), 'RoofRequestDetail');
      expectMatchesSchema(toListItem(row), 'RoofRequestListItem');
      expectMatchesSchema(toPublic(row, { summaryEnabled: true }), 'PublicRoofRequest');
    }
  });

  it('finds a request by its public token and refuses a wrong one', async () => {
    const repo = createRoofRequestRepo(db);

    expect(await repo.findByIdAndToken(MEASURED.id, MEASURED.token)).not.toBeNull();
    // right id, wrong token -> nothing (the route answers 404, not 401; BE-4.4)
    expect(await repo.findByIdAndToken(MEASURED.id, 'wrong-token')).toBeNull();
    // right token, wrong request
    expect(await repo.findByIdAndToken(QUEUED.id, MEASURED.token)).toBeNull();
  });

  it('only stores the hash of the public token', async () => {
    const row = await db.roofRequest.findUniqueOrThrow({ where: { id: MEASURED.id } });
    expect(row.publicTokenHash).toBe(hashToken(MEASURED.token));
    expect(row.publicTokenHash).not.toContain(MEASURED.token);
  });

  it('builds the public summary from the measurement and the current layout', async () => {
    const repo = createRoofRequestRepo(db);
    const measured = toPublic((await repo.findById(MEASURED.id))!, { summaryEnabled: true });
    expect(measured.summary).toMatchObject({
      roofAreaSlopedM2: expect.any(Number),
      panelCount: expect.any(Number),
      kwp: expect.any(Number),
    });

    // no measurement -> no summary, and the switch turns it off entirely (BE-4.4)
    expect(toPublic((await repo.findById(QUEUED.id))!, { summaryEnabled: true }).summary).toBeNull();
    expect(toPublic((await repo.findById(MEASURED.id))!, { summaryEnabled: false }).summary).toBeNull();
  });

  it('builds the public roof view (CC-4) under the same conditions as the summary', async () => {
    const repo = createRoofRequestRepo(db);
    const row = (await repo.findById(MEASURED.id))!;
    const view = toPublic(row, { summaryEnabled: true }).roofView;
    const detail = toDetail(row);
    expect(view).toEqual({
      footprint: detail.measurement!.building.footprint,
      facets: detail.measurement!.facets,
      edges: detail.measurement!.edges,
      panels: detail.layout!.panels,
      perFacet: detail.layout!.perFacet,
    });
    // only what the drawing needs: no drainage, warnings or source
    expect(JSON.stringify(view)).not.toContain('gutterRuns');

    expect(toPublic((await repo.findById(QUEUED.id))!, { summaryEnabled: true }).roofView).toBeNull();
    expect(toPublic(row, { summaryEnabled: false }).roofView).toBeNull();
  });

  it('lists newest first, filters and pages', async () => {
    const repo = createRoofRequestRepo(db);

    const all = await repo.list({ pageSize: 100 });
    const dates = all.items.map((r) => r.createdAt.getTime());
    expect(dates).toEqual([...dates].sort((a, b) => b - a));

    const measured = await repo.list({ measurementStatus: 'measured', pageSize: 100 });
    expect(measured.total).toBe(6);
    expect(measured.items.every((r) => r.measurementStatus === 'measured')).toBe(true);

    const quoted = await repo.list({ salesStatus: 'quoted', pageSize: 100 });
    expect(quoted.total).toBe(1);

    const page2 = await repo.list({ page: 2, pageSize: 4 });
    expect(page2).toMatchObject({ page: 2, pageSize: 4, total: 10 });
    expect(page2.items).toHaveLength(4);
    expect(page2.items.map((r) => r.id)).not.toEqual(all.items.slice(0, 4).map((r) => r.id));
  });

  it('searches the address label, the contact name and the e-mail', async () => {
    const repo = createRoofRequestRepo(db);
    const row = await db.roofRequest.findUniqueOrThrow({ where: { id: MEASURED.id } });
    const { label } = row.address as { label: string };
    const { name } = row.contact as { name: string };

    for (const search of [label.slice(0, 8), name, row.contactEmail.toUpperCase()]) {
      const found = await repo.list({ search, pageSize: 100 });
      expect(
        found.items.map((r) => r.id),
        `search ${search}`,
      ).toContain(MEASURED.id);
    }
    expect((await repo.list({ search: 'no-such-address-anywhere' })).total).toBe(0);
  });

  it('counts the requests of one e-mail since a moment (BE-4.5)', async () => {
    const repo = createRoofRequestRepo(db);
    const row = await db.roofRequest.findUniqueOrThrow({ where: { id: MEASURED.id } });

    expect(await repo.countByEmailSince(row.contactEmail.toUpperCase(), new Date(0))).toBeGreaterThan(0);
    expect(await repo.countByEmailSince(row.contactEmail, new Date('2100-01-01'))).toBe(0);
  });
});

describe('products (BE-2.3)', () => {
  it('lists the active products as contract DTOs', async () => {
    const products = await createProductRepo(db).listActive();
    expect(products.length).toBeGreaterThan(0);
    for (const p of products) expectMatchesSchema(toProduct(p), 'Product');
    // ordered by power
    expect(products.map((p) => p.powerWp)).toEqual([...products.map((p) => p.powerWp)].sort((a, b) => a - b));
  });

  it('leaves inactive products out', async () => {
    await withRollback(db, async (tx) => {
      const [first] = await createProductRepo(tx).listActive();
      await tx.product.update({ where: { id: first!.id }, data: { active: false } });

      const after = await createProductRepo(tx).listActive();
      expect(after.map((p) => p.id)).not.toContain(first!.id);
      expect(await createProductRepo(tx).findById(first!.id)).not.toBeNull();
    });

    // the rollback put it back
    expect((await createProductRepo(db).listActive()).length).toBeGreaterThan(0);
  });
});

describe('auth repository (BE-2.3, used by BE-7.1)', () => {
  it('finds a seeded staff user case-insensitively and maps it to StaffUser', async () => {
    const repo = createAuthRepo(db);
    const [seeded] = await db.user.findMany({ orderBy: { email: 'asc' }, take: 1 });

    const user = await repo.findUserByEmail(seeded!.email.toUpperCase());
    expect(user?.id).toBe(seeded!.id);

    const dto = toStaffUser(user!);
    expectMatchesSchema(dto, 'StaffUser');
    // the password hash never reaches the DTO
    expect(JSON.stringify(dto)).not.toContain('argon2');
  });

  it('returns null for an unknown e-mail', async () => {
    expect(await createAuthRepo(db).findUserByEmail('nobody@example.test')).toBeNull();
  });

  it('creates, finds and deletes a session, and ignores an expired one', async () => {
    await withRollback(db, async (tx) => {
      const repo = createAuthRepo(tx);
      const user = await tx.user.findFirstOrThrow();
      const future = new Date(Date.now() + 60_000);

      const session = await repo.createSession(user.id, 'session-token-1', future);
      expect(session.tokenHash).not.toContain('session-token-1');

      const found = await repo.findValidSession('session-token-1');
      expect(found?.user.id).toBe(user.id);
      expect(await repo.findValidSession('other-token')).toBeNull();

      // an expired session is not valid, and housekeeping removes it
      await repo.createSession(user.id, 'session-token-expired', new Date(Date.now() - 1000));
      expect(await repo.findValidSession('session-token-expired')).toBeNull();
      expect(await repo.deleteExpiredSessions()).toBe(1);

      await repo.deleteSession('session-token-1');
      expect(await repo.findValidSession('session-token-1')).toBeNull();
      // deleting it again is not an error
      await expect(repo.deleteSession('session-token-1')).resolves.toBeUndefined();
    });
  });
});

// BE-4.1/4.2/4.4/4.5: the whole customer flow against the real database and the inline queue.
import { afterEach, beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { DbConnection } from '../../src/db';
import { createMeasureRoofHandler, MEASURE_ROOF_JOB } from '../../src/jobs/measure-roof';
import { createInlineQueue } from '../../src/jobs/queue';
import { createFixtureRoofDataProvider } from '../../src/providers/roof-data/fixture';
import { hashToken } from '../../src/modules/roof-requests/repo';
import { roofRequestRoutes } from '../../src/modules/roof-requests/routes';
import { buildTestApp, type TestApp } from '../helpers/app';
import { expectMatchesContract } from '../helpers/contract';
import { createTestDb, testDatabaseUrl } from '../helpers/db';

let db: DbConnection;
beforeAll(() => {
  db = createTestDb();
});
afterAll(async () => {
  await db.$disconnect();
});

let t: TestApp | undefined;
afterEach(async () => {
  await t?.app.close();
  t = undefined;
  // the flow tests write real rows; remove only what they created
  await db.roofRequest.deleteMany({ where: { contactEmail: { endsWith: '@flow.test' } } });
});

const body = (over: Record<string, unknown> = {}) => ({
  address: { id: 'fixture-addr-1', label: 'Tamme tn 5, Tartu', lat: 58.3506, lng: 26.7164 },
  buildingId: 'fixture-bld-gable-10x8-30',
  contact: { name: 'Jaan Tamm', email: 'jaan@flow.test', phone: null },
  notes: null,
  consent: { accepted: true, textVersion: 'privacy-2026-11' },
  ...over,
});

/** The app with a real database and the measure-roof worker running in process. */
async function buildFlowApp(): Promise<TestApp> {
  const queue = createInlineQueue();
  queue.work(MEASURE_ROOF_JOB, createMeasureRoofHandler({ db, roofData: createFixtureRoofDataProvider() }));
  return buildTestApp(
    { DATABASE_URL: testDatabaseUrl() },
    async (app: FastifyInstance) => {
      await app.register(roofRequestRoutes, { queue });
    },
    { featureRoutes: false },
  );
}

const post = async (app: FastifyInstance, payload: object) => {
  const res = await app.inject({ method: 'POST', url: '/v1/roof-requests', payload });
  // The inline publisher acknowledges before processing finishes, just like the durable queue.
  if (res.statusCode === 202) {
    const { id } = res.json() as { id: string };
    await vi.waitFor(
      async () => {
        const row = await db.roofRequest.findUnique({ where: { id } });
        if (row) expect(['queued', 'measuring']).not.toContain(row.measurementStatus);
      },
      { timeout: 5000 },
    );
  }
  return res;
};

describe('POST /v1/roof-requests (BE-4.1)', () => {
  it('202 with a token, and only the hash reaches the database', async () => {
    t = await buildFlowApp();
    const res = await post(t.app, body());

    expectMatchesContract(res, 'createRoofRequest', 202);
    const { id, publicToken } = res.json() as { id: string; publicToken: string };
    expect(publicToken.length).toBeGreaterThanOrEqual(20);

    const row = await db.roofRequest.findUniqueOrThrow({ where: { id } });
    expect(row.publicTokenHash).toBe(hashToken(publicToken));
    // the token itself is nowhere in the row
    expect(JSON.stringify(row)).not.toContain(publicToken);
    expect(row.contactEmail).toBe('jaan@flow.test');
    expect((row.consent as { acceptedAt: string }).acceptedAt).toMatch(/^\d{4}-/);
  });

  it('422 for an invalid body', async () => {
    t = await buildFlowApp();
    const res = await post(t.app, body({ contact: { name: 'X', email: 'not-an-email' } }));
    expectMatchesContract(res, 'createRoofRequest', 422);
    const fields = (res.json().errors as { field: string }[]).map((e) => e.field);
    expect(fields).toContain('contact.email');
  });

  it('the honeypot answers 202 but stores nothing', async () => {
    t = await buildFlowApp();
    const before = await db.roofRequest.count();
    const res = await post(t.app, body({ website: 'https://spam.example' }));

    expectMatchesContract(res, 'createRoofRequest', 202);
    expect(await db.roofRequest.count()).toBe(before);
    // the id it hands back does not exist
    const { id } = res.json() as { id: string };
    expect(await db.roofRequest.findUnique({ where: { id } })).toBeNull();
  });
});

describe('measure-roof worker (BE-4.2)', () => {
  it('a request with roof data ends up measured, with a layout and a summary', async () => {
    t = await buildFlowApp();
    const res = await post(t.app, body());
    const { id, publicToken } = res.json() as { id: string; publicToken: string };

    // the inline queue runs the job during publish, so the request is already done
    const row = await db.roofRequest.findUniqueOrThrow({
      where: { id },
      include: { measurements: true, layouts: true },
    });
    expect(row.measurementStatus).toBe('measured');
    expect(row.measurements).toHaveLength(1);
    expect(row.layouts).toHaveLength(1);
    expect(row.layouts[0]!.isCurrent).toBe(true);

    const status = await t.app.inject({
      method: 'GET',
      url: `/v1/roof-requests/${id}?token=${encodeURIComponent(publicToken)}`,
    });
    expectMatchesContract(status, 'getRoofRequestPublic', 200);
    const published = status.json() as {
      measurementStatus: string;
      summary: { kwp: number } | null;
      roofView: { facets: unknown[]; panels: unknown[] } | null;
    };
    expect(published.measurementStatus).toBe('measured');
    expect(published.summary?.kwp).toBeGreaterThan(0);
    // CC-4: the customer gets the roof and the panels for the 3D view
    expect(published.roofView?.facets.length).toBeGreaterThan(0);
    expect(published.roofView?.panels.length).toBeGreaterThan(0);
  });

  it('no building → needs_manual_review with CUSTOMER_SKIPPED_BUILDING', async () => {
    t = await buildFlowApp();
    const res = await post(t.app, body({ buildingId: null }));
    const { id } = res.json() as { id: string };

    const row = await db.roofRequest.findUniqueOrThrow({ where: { id } });
    expect(row.measurementStatus).toBe('needs_manual_review');
    expect(row.measurementError).toMatchObject({ code: 'CUSTOMER_SKIPPED_BUILDING' });
  });

  it('a building without roof data → needs_manual_review with NO_ROOF_DATA', async () => {
    t = await buildFlowApp();
    const res = await post(t.app, body({ buildingId: 'fixture-bld-gable-10x8-30-shed' }));
    const { id } = res.json() as { id: string };

    const row = await db.roofRequest.findUniqueOrThrow({ where: { id } });
    expect(row.measurementStatus).toBe('needs_manual_review');
    expect(row.measurementError).toMatchObject({ code: 'NO_ROOF_DATA' });
  });

  it('a redelivered job does not measure a second time', async () => {
    t = await buildFlowApp();
    const res = await post(t.app, body());
    const { id } = res.json() as { id: string };

    const again = createMeasureRoofHandler({ db, roofData: createFixtureRoofDataProvider() });
    await again({ requestId: id });

    const row = await db.roofRequest.findUniqueOrThrow({ where: { id }, include: { measurements: true } });
    expect(row.measurements).toHaveLength(1);
  });
});

describe('GET /v1/roof-requests/{id} (BE-4.4)', () => {
  it('404 for a wrong token, an unknown id and a malformed id', async () => {
    t = await buildFlowApp();
    const res = await post(t.app, body());
    const { id, publicToken } = res.json() as { id: string; publicToken: string };

    const wrongToken = await t.app.inject({
      method: 'GET',
      url: `/v1/roof-requests/${id}?token=${'x'.repeat(43)}`,
    });
    expectMatchesContract(wrongToken, 'getRoofRequestPublic', 404);

    const unknownId = await t.app.inject({
      method: 'GET',
      url: `/v1/roof-requests/11111111-1111-4111-8111-111111111111?token=${encodeURIComponent(publicToken)}`,
    });
    expectMatchesContract(unknownId, 'getRoofRequestPublic', 404);

    const malformed = await t.app.inject({
      method: 'GET',
      url: '/v1/roof-requests/nope?token=' + 'x'.repeat(43),
    });
    expectMatchesContract(malformed, 'getRoofRequestPublic', 404);
  });

  it('hides the summary when PUBLIC_SUMMARY_ENABLED is false', async () => {
    const queue = createInlineQueue();
    queue.work(MEASURE_ROOF_JOB, createMeasureRoofHandler({ db, roofData: createFixtureRoofDataProvider() }));
    t = await buildTestApp(
      { DATABASE_URL: testDatabaseUrl(), PUBLIC_SUMMARY_ENABLED: 'false' },
      async (app: FastifyInstance) => {
        await app.register(roofRequestRoutes, { queue });
      },
      { featureRoutes: false },
    );

    const res = await post(t.app, body());
    const { id, publicToken } = res.json() as { id: string; publicToken: string };
    const status = await t.app.inject({
      method: 'GET',
      url: `/v1/roof-requests/${id}?token=${encodeURIComponent(publicToken)}`,
    });

    expectMatchesContract(status, 'getRoofRequestPublic', 200);
    expect((status.json() as { summary: unknown }).summary).toBeNull();
    expect((status.json() as { roofView: unknown }).roofView).toBeNull();
    // the customer's own data never appears in the public answer
    expect(status.body).not.toContain('jaan@flow.test');
  });

  it('never exposes contact details', async () => {
    t = await buildFlowApp();
    const res = await post(t.app, body());
    const { id, publicToken } = res.json() as { id: string; publicToken: string };
    const status = await t.app.inject({
      method: 'GET',
      url: `/v1/roof-requests/${id}?token=${encodeURIComponent(publicToken)}`,
    });
    expect(status.body).not.toContain('Jaan Tamm');
    expect(status.body).not.toContain('jaan@flow.test');
  });
});

describe('spam protection (BE-4.5)', () => {
  it('429 with Retry-After after 3 requests from one e-mail address', async () => {
    t = await buildFlowApp();
    let last = await post(t.app, body());
    for (let i = 0; i < 3 && last.statusCode === 202; i += 1) last = await post(t.app, body());

    expectMatchesContract(last, 'createRoofRequest', 429);
    expect(Number(last.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('refuses a body larger than 16 kB', async () => {
    t = await buildFlowApp();
    const res = await post(t.app, body({ notes: 'x'.repeat(20 * 1024) }));
    expect(res.statusCode).toBe(413);
  });
});

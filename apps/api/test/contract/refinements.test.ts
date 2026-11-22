// AI-1 / CC-6: GET and POST /v1/admin/roof-requests/{id}/refinements against the seeded database,
// with the refine-roof job running in process on a scripted agent and a fake orthophoto.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import type { RoofMeasurement, RoofRefinement, RoofRefinementList } from '@roofit/contracts';
import { toLocal } from '@roofit/roof-geometry';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { overviewFrame } from '../../src/ai/refiner/context';
import type { DbConnection } from '../../src/db';
import { createInlineQueue } from '../../src/jobs/queue';
import { REFINE_ROOF_JOB } from '../../src/jobs/refine-roof';
import { autoRefine } from '../../src/modules/refinements/service';
import { toPixel } from '../../src/providers/imagery/orthophoto';
import { buildTestApp, type TestApp } from '../helpers/app';
import { createTestStaff, loginCookie } from '../helpers/auth';
import { expectMatchesContract, expectMatchesSchema } from '../helpers/contract';
import { createTestDb } from '../helpers/db';
import { fakeImagery, fakeSessions, idle, zoomThenSubmit } from '../helpers/fake-agent';

const STAFF = 'admin-refinements@auth.test';
const PILLIROO = '435acb8b-8214-424d-a053-dd3ddaf5fb43'; // measured, with a current layout
const QUEUED = '3f30e55c-9687-414a-8618-4349822445d7'; // no measurement yet
const UNKNOWN = '00000000-0000-4000-8000-000000000000';
const AI_ENV = {
  WORKER_INLINE: 'true',
  AI_REFINEMENT: 'manual',
  ANTHROPIC_API_KEY: 'sk-test-not-used',
  AI_AGENT_ID: 'agent_test',
  AI_ENVIRONMENT_ID: 'env_test',
};

const require = createRequire(import.meta.url);
const measurement = JSON.parse(
  readFileSync(require.resolve('@roofit/contracts/fixtures/measurements/pilliroo-11.json'), 'utf8'),
) as RoofMeasurement;

/** A chimney box on facet F2 of the seeded Pilliroo roof, in overview pixels. */
function chimneyOnF2(): [number, number, number, number] {
  const frame = overviewFrame(measurement);
  const ring = measurement.facets.find((f) => f.id === 'F2')!.polygon.coordinates[0]!.slice(0, -1);
  const pts = ring.map((p) => toPixel(frame, toLocal(p)));
  const cx = pts.reduce((s, p) => s + p.px, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.py, 0) / pts.length;
  return [cx - 12, cy - 12, cx + 12, cy + 12];
}

const SUBMISSION = {
  summary: 'Tahul F2 on korsten, mida mudelis pole.',
  confidence: 0.8,
  obstacles: [{ type: 'chimney', box: chimneyOnF2(), confidence: 0.9, evidence: 'Korsten, vari loodes.' }],
  facetFindings: [],
};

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
});

const list = (id: string, cookie?: string) =>
  t!.app.inject({
    method: 'GET',
    url: `/v1/admin/roof-requests/${id}/refinements`,
    headers: cookie ? { cookie } : {},
  });
const start = (id: string, cookie?: string) =>
  t!.app.inject({
    method: 'POST',
    url: `/v1/admin/roof-requests/${id}/refinements`,
    headers: cookie ? { cookie } : {},
  });

describe('AI refinements, AI_REFINEMENT=off (CC-6)', () => {
  it('list: 200 empty, 401 without a session, 404 unknown request; start: 409 AI_DISABLED', async () => {
    t = await buildTestApp();
    const cookie = await loginCookie(t.app, STAFF);
    const empty = await list(PILLIROO, cookie);
    expectMatchesContract(empty, 'listRoofRefinements', 200);
    expect(empty.json<RoofRefinementList>().items).toEqual([]);
    expectMatchesContract(await list(PILLIROO), 'listRoofRefinements', 401);
    expectMatchesContract(await list(UNKNOWN, cookie), 'listRoofRefinements', 404);
    const disabled = await start(PILLIROO, cookie);
    expectMatchesContract(disabled, 'startRoofRefinement', 409);
    expect(disabled.json()).toMatchObject({ code: 'AI_DISABLED' });
    expectMatchesContract(await start(PILLIROO), 'startRoofRefinement', 401);
  });
});

describe('AI refinements, AI_REFINEMENT=manual (CC-6)', () => {
  it('202 queued → the job runs the agent → completed with the suggestion; the measurement is untouched', async () => {
    const sessions = fakeSessions(zoomThenSubmit(SUBMISSION), { listCostCents: 42 });
    t = await buildTestApp(AI_ENV, undefined, { refiner: { sessions, imagery: fakeImagery() } });
    const cookie = await loginCookie(t.app, STAFF);
    const before = await db.roofMeasurement.findFirstOrThrow({ where: { requestId: PILLIROO } });

    const res = await start(PILLIROO, cookie);
    expectMatchesContract(res, 'startRoofRefinement', 202);
    const queued = res.json<RoofRefinement>();
    expect(queued).toMatchObject({ status: 'queued', measurementId: before.id, model: 'claude-opus-5-5' });

    let done: RoofRefinement | undefined;
    await vi.waitFor(
      async () => {
        const r = await list(PILLIROO, cookie);
        expectMatchesContract(r, 'listRoofRefinements', 200);
        done = r.json<RoofRefinementList>().items[0];
        expect(done?.status).toBe('completed');
      },
      { timeout: 10_000, interval: 100 },
    );
    expectMatchesSchema(done, 'RoofRefinement');
    expect(done).toMatchObject({
      id: queued.id,
      summary: SUBMISSION.summary,
      confidence: 0.8,
      imagery: 'Testfoto',
      costUsd: 0.42,
      error: null,
      obstacles: [{ id: 'AI1', type: 'chimney', facetId: 'F2', confidence: 0.9 }],
    });
    expect(done!.layoutImpact!.panelCountAfter).toBeLessThan(done!.layoutImpact!.panelCountBefore);
    // only ids go to the agent, never the address or the contact
    expect(sessions.created[0]).toMatchObject({ metadata: { requestId: PILLIROO, refinementId: queued.id } });
    expect(JSON.stringify(sessions.sent)).not.toMatch(/Pilliroo|Tammiste|@/);
    // shadow mode: the stored measurement does not change
    const after = await db.roofMeasurement.findUniqueOrThrow({ where: { id: before.id } });
    expect(after.obstacles).toEqual(before.obstacles);
  });

  it('an agent that never submits leaves a failed refinement with the reason', async () => {
    const sessions = fakeSessions((sent) => (sent.type === 'user.message' ? [idle('budget_reached')] : []));
    t = await buildTestApp(AI_ENV, undefined, { refiner: { sessions, imagery: fakeImagery() } });
    const cookie = await loginCookie(t.app, STAFF);
    expectMatchesContract(await start(PILLIROO, cookie), 'startRoofRefinement', 202);
    await vi.waitFor(
      async () => {
        const item = (await list(PILLIROO, cookie)).json<RoofRefinementList>().items[0];
        expect(item).toMatchObject({ status: 'failed', error: expect.stringContaining('eelarve') });
      },
      { timeout: 10_000, interval: 100 },
    );
  });

  it('409 NO_MEASUREMENT before the measurement, 409 REFINEMENT_RUNNING while one runs, 404 unknown', async () => {
    // no refinement starts here, so the agent is never called
    t = await buildTestApp(AI_ENV, undefined, {
      refiner: { sessions: fakeSessions(() => []), imagery: fakeImagery() },
    });
    const cookie = await loginCookie(t.app, STAFF);
    const none = await start(QUEUED, cookie);
    expectMatchesContract(none, 'startRoofRefinement', 409);
    expect(none.json()).toMatchObject({ code: 'NO_MEASUREMENT' });
    expectMatchesContract(await start(UNKNOWN, cookie), 'startRoofRefinement', 404);

    // a refinement that is already queued blocks a second one
    const measurementId = (await db.roofMeasurement.findFirstOrThrow({ where: { requestId: PILLIROO } })).id;
    await db.roofRefinement.create({
      data: { requestId: PILLIROO, measurementId, model: 'claude-opus-5-5' },
    });
    const busy = await start(PILLIROO, cookie);
    expectMatchesContract(busy, 'startRoofRefinement', 409);
    expect(busy.json()).toMatchObject({ code: 'REFINEMENT_RUNNING' });
  });

  it('AI_REFINEMENT=auto: after a measurement one refinement is queued, never two at once', async () => {
    const queue = createInlineQueue();
    const published: unknown[] = [];
    queue.work(REFINE_ROOF_JOB, async (data) => {
      published.push(data);
    });
    const ai = {
      mode: 'auto' as const,
      agentId: 'a',
      environmentId: 'e',
      budgetCents: 300,
      timeoutMs: 60_000,
      publicDailyLimit: 20,
    };
    const onMeasured = autoRefine(db, { queue, ai });
    await onMeasured(PILLIROO);
    await onMeasured(PILLIROO); // already queued: nothing to do
    await queue.stop();
    expect(published).toHaveLength(1);
    expect(await db.roofRefinement.count({ where: { requestId: PILLIROO } })).toBe(1);
  });
});

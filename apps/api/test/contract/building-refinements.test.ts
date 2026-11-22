// CC-8: AI reviews on the building step (public). Fixture roofs (BUILDINGS=fixture), fake agent.
import type { RoofRefinement, RoofRefinementList } from '@roofit/contracts';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { DbConnection } from '../../src/db';
import { buildTestApp, type TestApp } from '../helpers/app';
import { expectMatchesContract } from '../helpers/contract';
import { createTestDb } from '../helpers/db';
import { fakeImagery, fakeSessions, zoomThenSubmit } from '../helpers/fake-agent';

const PILLIROO = 'ehr-121388566';
const SHED = 'fixture-bld-gable-10x8-30-shed'; // no roof data
const AI_ENV = {
  WORKER_INLINE: 'true',
  BUILDINGS: 'fixture',
  PRODUCTION_ESTIMATOR: 'simple',
  AI_REFINEMENT: 'manual',
  ANTHROPIC_API_KEY: 'sk-test-not-used',
  AI_AGENT_ID: 'agent_test',
  AI_ENVIRONMENT_ID: 'env_test',
};
const SUBMISSION = { summary: 'Erinevusi ei leitud.', confidence: 0.7, obstacles: [], facetFindings: [] };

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
  await db.roofRefinement.deleteMany({ where: { buildingId: { in: [PILLIROO, SHED] } } });
});

const list = (id: string) => t!.app.inject({ method: 'GET', url: `/v1/buildings/${id}/refinements` });
const start = (id: string) => t!.app.inject({ method: 'POST', url: `/v1/buildings/${id}/refinements` });

describe('AI reviews on the building step (CC-8)', () => {
  it('AI off: the list is empty and a start is 409 AI_DISABLED', async () => {
    t = await buildTestApp({ BUILDINGS: 'fixture' });
    const empty = await list(PILLIROO);
    expectMatchesContract(empty, 'listBuildingRefinements', 200);
    expect(empty.json<RoofRefinementList>().items).toEqual([]);
    const off = await start(PILLIROO);
    expectMatchesContract(off, 'startBuildingRefinement', 409);
    expect(off.json()).toMatchObject({ code: 'AI_DISABLED' });
  });

  it('202 → the agent reviews the building without a request; a second start reuses it', async () => {
    const sessions = fakeSessions(zoomThenSubmit(SUBMISSION), { listCostCents: 10 });
    t = await buildTestApp(AI_ENV, undefined, { refiner: { sessions, imagery: fakeImagery() } });
    const res = await start(PILLIROO);
    expectMatchesContract(res, 'startBuildingRefinement', 202);
    const queued = res.json<RoofRefinement>();
    expect(queued.measurementId).toBe(queued.id);

    await vi.waitFor(
      async () => {
        const r = await list(PILLIROO);
        expectMatchesContract(r, 'listBuildingRefinements', 200);
        expect(r.json<RoofRefinementList>().items[0]?.status).toBe('completed');
      },
      { timeout: 10_000, interval: 100 },
    );
    expect(sessions.created[0]).toMatchObject({
      metadata: { buildingId: PILLIROO, refinementId: queued.id },
    });

    const again = await start(PILLIROO);
    expect(again.json<RoofRefinement>().id).toBe(queued.id);
    expect(sessions.created).toHaveLength(1);
  });

  it('404 without roof data, 409 AI_DAILY_LIMIT when the day is used up', async () => {
    t = await buildTestApp({ ...AI_ENV, AI_PUBLIC_DAILY_LIMIT: '0' }, undefined, {
      refiner: { sessions: fakeSessions(zoomThenSubmit(SUBMISSION)), imagery: fakeImagery() },
    });
    const limited = await start(PILLIROO);
    expectMatchesContract(limited, 'startBuildingRefinement', 409);
    expect(limited.json()).toMatchObject({ code: 'AI_DAILY_LIMIT' });
    await t.app.close();
    t = await buildTestApp(AI_ENV, undefined, {
      refiner: { sessions: fakeSessions(zoomThenSubmit(SUBMISSION)), imagery: fakeImagery() },
    });
    const none = await start(SHED);
    expectMatchesContract(none, 'startBuildingRefinement', 404);
  });
});

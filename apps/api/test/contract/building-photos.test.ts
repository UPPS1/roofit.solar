// CC-9: photos on the building step → the building AI review sees them → the request takes them over;
// the review stores the AI-corrected layout (refinedLayout). Fixture roofs, fake agent, memory storage.
import type { RoofPhotoUploadResult, RoofRefinement, RoofRefinementList } from '@roofit/contracts';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { DbConnection } from '../../src/db';
import { createMemoryPhotoStorage } from '../../src/storage/photo-storage';
import { buildTestApp, type TestApp } from '../helpers/app';
import { expectMatchesContract } from '../helpers/contract';
import { createTestDb } from '../helpers/db';
import { fakeImagery, fakeSessions, zoomThenSubmit } from '../helpers/fake-agent';

const PILLIROO = 'ehr-121388566';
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

function multipart(parts: ({ name: string; value: string } | { name: string; file: Buffer })[]) {
  const boundary = '----roofit-cc9';
  const chunks: Buffer[] = [];
  for (const p of parts) {
    chunks.push(Buffer.from(`--${boundary}\r\n`));
    if ('value' in p)
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${p.name}"\r\n\r\n${p.value}\r\n`));
    else
      chunks.push(
        Buffer.from(
          `Content-Disposition: form-data; name="${p.name}"; filename="foto.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`,
        ),
        p.file,
        Buffer.from('\r\n'),
      );
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(chunks),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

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
  await db.roofRefinement.deleteMany({ where: { buildingId: PILLIROO } });
  await db.roofPhoto.deleteMany({ where: { buildingId: PILLIROO } });
  await db.roofRequest.deleteMany({ where: { contactEmail: 'cc9@photos.test' } });
});

describe('building-step photos and the AI-corrected layout (CC-9)', () => {
  it('upload → review with the photos (refinedLayout stored) → the request takes the photos over', async () => {
    const sessions = fakeSessions(zoomThenSubmit(SUBMISSION), { listCostCents: 5 });
    t = await buildTestApp(AI_ENV, undefined, {
      photoStorage: createMemoryPhotoStorage(),
      refiner: { sessions, imagery: fakeImagery() },
    });
    const jpeg = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#7a5' } })
      .jpeg()
      .toBuffer();

    const noConsent = await t.app.inject({
      method: 'POST',
      url: `/v1/buildings/${PILLIROO}/photos`,
      ...multipart([{ name: 'photos', file: jpeg }]),
    });
    expectMatchesContract(noConsent, 'uploadBuildingPhotos', 422);

    const up = await t.app.inject({
      method: 'POST',
      url: `/v1/buildings/${PILLIROO}/photos`,
      ...multipart([
        { name: 'consent', value: 'true' },
        { name: 'photos', file: jpeg },
      ]),
    });
    expectMatchesContract(up, 'uploadBuildingPhotos', 201);
    const photoIds = up.json<RoofPhotoUploadResult>().items.map((i) => i.id);
    expect(photoIds).toHaveLength(1);

    const start = await t.app.inject({
      method: 'POST',
      url: `/v1/buildings/${PILLIROO}/refinements`,
      payload: { photoIds },
    });
    expectMatchesContract(start, 'startBuildingRefinement', 202);
    const queued = start.json<RoofRefinement>();
    let done: RoofRefinement | undefined;
    await vi.waitFor(
      async () => {
        const r = await t!.app.inject({ method: 'GET', url: `/v1/buildings/${PILLIROO}/refinements` });
        expectMatchesContract(r, 'listBuildingRefinements', 200);
        done = r.json<RoofRefinementList>().items[0];
        expect(done?.status).toBe('completed');
      },
      { timeout: 10_000, interval: 100 },
    );
    expect(done).toMatchObject({ id: queued.id, photoIds });
    expect(done!.refinedLayout?.totals.panelCount).toBeGreaterThan(0);
    expect(sessions.sent.length).toBeGreaterThan(0);

    // a start with the same photos reuses the review, without photos it is a new one
    const again = await t.app.inject({
      method: 'POST',
      url: `/v1/buildings/${PILLIROO}/refinements`,
      payload: { photoIds },
    });
    expect(again.json<RoofRefinement>().id).toBe(queued.id);

    const created = await t.app.inject({
      method: 'POST',
      url: '/v1/roof-requests',
      payload: {
        address: { id: 'ads-3759881', label: 'Pilliroo tn 11', lat: 58.365, lng: 24.572 },
        buildingId: PILLIROO,
        contact: { name: 'Foto Klient', email: 'cc9@photos.test', phone: null },
        notes: null,
        consent: { accepted: true, textVersion: 'privacy-2026-11' },
        photoIds,
      },
    });
    expect(created.statusCode).toBe(202);
    const requestId = created.json<{ id: string }>().id;
    const attached = await db.roofPhoto.findMany({ where: { id: { in: photoIds } } });
    expect(attached.map((p) => p.requestId)).toEqual([requestId]);
  });
});

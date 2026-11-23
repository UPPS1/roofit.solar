// Makes the job queue available as `app.queue` and starts/stops it with the app (BE-4.2).
//
// WORKER_INLINE=true (development, tests): jobs run in the API process, so there is no worker to
// start. Otherwise pg-boss stores the job in Postgres and `pnpm dev:worker` picks it up.
import { createFotoladuClient } from '../providers/oblique';
import Anthropic from '@anthropic-ai/sdk';
import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import { sdkSessions, type SessionsApi } from '../ai/refiner/session';
import { MEASURE_ROOF_JOB, createMeasureRoofHandler } from '../jobs/measure-roof';
import { createPgBossQueue } from '../jobs/pg-boss-queue';
import { createInlineQueue, type Queue } from '../jobs/queue';
import { REFINE_ROOF_JOB, createRefineRoofHandler } from '../jobs/refine-roof';
import { autoRefine, autoRefineForPhotos } from '../modules/refinements/service';
import { createMaaametOrthophoto, type OrthophotoProvider } from '../providers/imagery/orthophoto';
import { createRoofDataProvider } from '../providers/roof-data';

export type QueuePluginOptions = {
  queue?: Queue;
  /** Tests replace the Managed Agents client and the orthophoto service (AI-1). */
  refiner?: { sessions?: SessionsApi; imagery?: OrthophotoProvider };
};

export const queuePlugin = fp(async (app: FastifyInstance, opts: QueuePluginOptions) => {
  const { databaseUrl, workerInline } = app.config;
  const queue =
    opts.queue ??
    (workerInline || databaseUrl === null
      ? createInlineQueue({
          onError: (job, err) => {
            app.log.warn({ job, err: String(err) }, 'inline job failed');
          },
        })
      : createPgBossQueue(databaseUrl));

  // in-process execution needs the worker registered here; a separate worker registers its own
  if (queue.name !== 'pg-boss') {
    const { ai } = app.config;
    queue.work(
      MEASURE_ROOF_JOB,
      createMeasureRoofHandler({
        db: app.db,
        roofData: createRoofDataProvider(app.config, app.db),
        log: app.log,
        ...(ai?.mode === 'auto' ? { onMeasured: autoRefine(app.db, { queue, ai }, app.log) } : {}),
      }),
    );
    if (ai !== null) {
      queue.work(
        REFINE_ROOF_JOB,
        createRefineRoofHandler({
          db: app.db,
          ai,
          imagery: opts.refiner?.imagery ?? createMaaametOrthophoto(),
          sessions: opts.refiner?.sessions ?? sdkSessions(new Anthropic()),
          roofData: createRoofDataProvider(app.config, app.db),
          log: app.log,
          photos: app.photoStorage,
          ...(app.config.oblique
            ? {
                oblique: {
                  client: createFotoladuClient(app.config.oblique),
                  retentionMonths: app.config.retentionMonths,
                },
              }
            : {}),
          ...(ai.mode === 'auto'
            ? { onPhotosMissed: autoRefineForPhotos(app.db, { queue, ai }, app.log) }
            : {}),
        }),
      );
    }
  }

  await queue.start();
  app.decorate('queue', queue);
  app.addHook('onClose', async () => {
    await queue.stop();
  });
});

declare module 'fastify' {
  interface FastifyInstance {
    queue: Queue;
  }
}

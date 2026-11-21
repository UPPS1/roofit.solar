// Makes the job queue available as `app.queue` and starts/stops it with the app (BE-4.2).
//
// WORKER_INLINE=true (development, tests): jobs run in the API process, so there is no worker to
// start. Otherwise pg-boss stores the job in Postgres and `pnpm dev:worker` picks it up.
import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import { MEASURE_ROOF_JOB, createMeasureRoofHandler } from '../jobs/measure-roof';
import { createPgBossQueue } from '../jobs/pg-boss-queue';
import { createInlineQueue, type Queue } from '../jobs/queue';
import { createFixtureRoofDataProvider } from '../providers/roof-data/fixture';

export type QueuePluginOptions = { queue?: Queue };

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
    queue.work(
      MEASURE_ROOF_JOB,
      createMeasureRoofHandler({
        db: app.db,
        roofData: createFixtureRoofDataProvider(),
        log: app.log,
      }),
    );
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

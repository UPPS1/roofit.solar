// pg-boss queue against Postgres (BE-4.2). Used by the API and by `pnpm dev:worker`.
import { PgBoss } from 'pg-boss';
import type { JobHandler, Queue } from './queue';

/** measure-roof: 3 attempts with exponential backoff, 120 s timeout (BE-4.2). */
export const JOB_DEFAULTS = {
  retryLimit: 3,
  retryDelay: 5,
  retryBackoff: true,
  expireInSeconds: 120,
} as const;

export function createPgBossQueue(connectionString: string): Queue {
  const boss = new PgBoss({ connectionString, schema: 'pgboss' });
  const workers: { job: string; handler: JobHandler<unknown> }[] = [];
  const ensured = new Set<string>();
  let started = false;

  /**
   * pg-boss 12 refuses to send to a queue that does not exist, and the API publishes jobs that a
   * separate worker process consumes, so the publisher has to create the queue too. Idempotent.
   */
  const ensureQueue = async (job: string) => {
    if (ensured.has(job)) return;
    await boss.createQueue(job);
    ensured.add(job);
  };

  // pg-boss delivers an array of jobs; this queue handles them one at a time
  const register = async (job: string, handler: JobHandler<unknown>) => {
    await ensureQueue(job);
    await boss.work(job, { batchSize: 1, ...JOB_DEFAULTS }, async ([item]) => {
      if (item === undefined) return;
      // retryCount: 0 on the first run, retryLimit on the last one (BE-6.1)
      await handler(item.data, {
        attempt: item.retryCount + 1,
        lastAttempt: item.retryCount >= JOB_DEFAULTS.retryLimit,
      });
    });
  };

  return {
    name: 'pg-boss',
    work(job, handler) {
      workers.push({ job, handler: handler as JobHandler<unknown> });
    },
    async publish(job, data) {
      await ensureQueue(job);
      await boss.send(job, data as object, JOB_DEFAULTS);
    },
    async start() {
      if (started) return;
      await boss.start();
      started = true;
      for (const w of workers) await register(w.job, w.handler);
    },
    async stop() {
      if (!started) return;
      started = false;
      await boss.stop({ graceful: true });
    },
  };
}

// BE-4.2: the real pg-boss queue against Postgres.
//
// Regression: pg-boss 12 refuses to send to a queue that does not exist. The API publishes
// measure-roof but registers no worker for it (a separate process does), so publishing used to
// fail with PGBOSS_QUEUE_NOT_FOUND and the endpoint answered 500.
import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { createPgBossQueue } from '../../src/jobs/pg-boss-queue';
import type { Queue } from '../../src/jobs/queue';
import { testDatabaseUrl } from '../helpers/db';

// a fresh queue name per run: a queue left behind by an earlier run would hide the regression
const JOB = `test-measure-roof-${randomUUID().slice(0, 8)}`;

let publisher: Queue | undefined;
let consumer: Queue | undefined;
afterEach(async () => {
  await publisher?.stop();
  await consumer?.stop();
  publisher = undefined;
  consumer = undefined;
});

describe('pg-boss queue (BE-4.2)', () => {
  it('publishes without a worker registered, then another process runs the job', async () => {
    // the API side: it only sends
    publisher = createPgBossQueue(testDatabaseUrl());
    await publisher.start();
    await expect(publisher.publish(JOB, { requestId: 'r1' })).resolves.toBeUndefined();

    // the worker side: a separate queue instance picks the job up
    const seen: unknown[] = [];
    consumer = createPgBossQueue(testDatabaseUrl());
    consumer.work(JOB, (data) => {
      seen.push(data);
      return Promise.resolve();
    });
    await consumer.start();

    const deadline = Date.now() + 20_000;
    while (seen.length === 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 250));
    }
    expect(seen).toEqual([{ requestId: 'r1' }]);
  }, 40_000);
});

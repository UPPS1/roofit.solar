// buildTestApp: the real app with a test configuration and captured logs. BE-1.4.
import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { LOG_REDACT_PATHS, buildApp, type BuildAppOptions } from '../../src/app';
import { loadConfig } from '../../src/config';
import { testDatabaseUrl } from './db';

export type TestApp = { app: FastifyInstance; logs: Record<string, unknown>[] };

/**
 * The database of the test configuration (BE-2.1). Tests that need no database never connect, and
 * `DATABASE_URL` is required outside `NODE_ENV=test`, so tests that override `NODE_ENV` need a value.
 * The name differs from the development database so that an accidental query cannot touch dev data.
 * Same URL as the global setup (`TEST_DATABASE_URL`, else `DATABASE_URL` + `_test`), so a Postgres on
 * another port works too; without either variable it is `localhost:5432/roofit_test`.
 */
export const TEST_DATABASE_URL = testDatabaseUrl();

/**
 * Builds the app with NODE_ENV=test (contract validation `strict`: a response that does not match
 * the contract fails the request). `setup` can register extra test-only routes before `ready()`.
 */
export async function buildTestApp(
  env: Record<string, string> = {},
  setup?: (app: FastifyInstance) => void | Promise<void>,
  opts: {
    featureRoutes?: boolean;
    refiner?: BuildAppOptions['refiner'];
    photoStorage?: BuildAppOptions['photoStorage'];
  } = {},
): Promise<TestApp> {
  const logs: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      for (const line of String(chunk).split('\n').filter(Boolean)) logs.push(JSON.parse(line));
      cb();
    },
  });
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: TEST_DATABASE_URL, ...env });
  const app = await buildApp(config, {
    logger: { level: 'info', stream, redact: { paths: LOG_REDACT_PATHS, censor: '[redacted]' } },
    ...(opts.featureRoutes === undefined ? {} : { featureRoutes: opts.featureRoutes }),
    ...(opts.refiner === undefined ? {} : { refiner: opts.refiner }),
    ...(opts.photoStorage === undefined ? {} : { photoStorage: opts.photoStorage }),
  });
  if (setup) await setup(app);
  await app.ready();
  return { app, logs };
}

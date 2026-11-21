// buildTestApp: the real app with a test configuration and captured logs. BE-1.4.
import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { LOG_REDACT_PATHS, buildApp } from '../../src/app';
import { loadConfig } from '../../src/config';

export type TestApp = { app: FastifyInstance; logs: Record<string, unknown>[] };

/**
 * Builds the app with NODE_ENV=test (contract validation `strict`: a response that does not match
 * the contract fails the request). `setup` can register extra test-only routes before `ready()`.
 */
export async function buildTestApp(
  env: Record<string, string> = {},
  setup?: (app: FastifyInstance) => void | Promise<void>,
): Promise<TestApp> {
  const logs: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      for (const line of String(chunk).split('\n').filter(Boolean)) logs.push(JSON.parse(line));
      cb();
    },
  });
  const config = loadConfig({ NODE_ENV: 'test', ...env });
  const app = await buildApp(config, {
    logger: { level: 'info', stream, redact: { paths: LOG_REDACT_PATHS, censor: '[redacted]' } },
  });
  if (setup) await setup(app);
  await app.ready();
  return { app, logs };
}

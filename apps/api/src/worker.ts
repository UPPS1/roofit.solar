// Background worker process (BE-4.2): `pnpm dev:worker`.
// The API only publishes jobs; this process runs them. With WORKER_INLINE=true it is not needed.
import { ConfigError, loadConfig } from './config';
import { createDb } from './db';
import { MEASURE_ROOF_JOB, createMeasureRoofHandler } from './jobs/measure-roof';
import { createPgBossQueue } from './jobs/pg-boss-queue';
import { createFixtureRoofDataProvider } from './providers/roof-data/fixture';

// The repo root .env is for local development; in CI and production the environment is already set.
// Values that are already in the environment win, so `DATABASE_URL=... pnpm dev:api` still works.
function loadDotEnv(): void {
  try {
    process.loadEnvFile(new URL('../../../.env', import.meta.url));
  } catch {
    // no .env file: use the environment as it is
  }
}

loadDotEnv();

let config;
try {
  config = loadConfig();
} catch (err) {
  if (err instanceof ConfigError) {
    console.error(err.message);
    process.exit(1);
  }
  throw err;
}

if (config.databaseUrl === null) {
  console.error('The worker needs DATABASE_URL.');
  process.exit(1);
}

const db = createDb(config);
const queue = createPgBossQueue(config.databaseUrl);

queue.work(
  MEASURE_ROOF_JOB,
  createMeasureRoofHandler({
    db,
    roofData: createFixtureRoofDataProvider(),
    log: { info: (o, m) => console.log(m, o), warn: (o, m) => console.warn(m, o) },
  }),
);

await queue.start();
console.log(`worker: waiting for ${MEASURE_ROOF_JOB} jobs`);

const shutdown = async (signal: string) => {
  console.log(`worker: shutting down (${signal})`);
  await queue.stop();
  await db.$disconnect();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

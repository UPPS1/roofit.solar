// Background worker process (BE-4.2): `pnpm dev:worker`.
// The API only publishes jobs; this process runs them. With WORKER_INLINE=true it is not needed.
import { createFotoladuClient } from './providers/oblique';
import Anthropic from '@anthropic-ai/sdk';
import { sdkSessions } from './ai/refiner/session';
import { ConfigError, loadConfig } from './config';
import { createDb } from './db';
import { MEASURE_ROOF_JOB, createMeasureRoofHandler } from './jobs/measure-roof';
import { createPgBossQueue } from './jobs/pg-boss-queue';
import { REFINE_ROOF_JOB, createRefineRoofHandler } from './jobs/refine-roof';
import { autoRefine, autoRefineForPhotos } from './modules/refinements/service';
import { createLocalPhotoStorage } from './storage/photo-storage';
import { createMaaametOrthophoto } from './providers/imagery/orthophoto';
import { createRoofDataProvider } from './providers/roof-data';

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
// AI-2: the same directory as the API (on one host, or a shared volume)
const photoStorage = createLocalPhotoStorage(config.photoStorageDir);

const log = {
  info: (o: object, m: string) => console.log(m, o),
  warn: (o: object, m: string) => console.warn(m, o),
};
const { ai } = config;

queue.work(
  MEASURE_ROOF_JOB,
  createMeasureRoofHandler({
    db,
    roofData: createRoofDataProvider(config, db),
    log,
    ...(ai?.mode === 'auto' ? { onMeasured: autoRefine(db, { queue, ai }, log) } : {}),
  }),
);
// AI-1: the roof refiner agent, when AI_REFINEMENT is manual or auto
if (ai !== null) {
  queue.work(
    REFINE_ROOF_JOB,
    createRefineRoofHandler({
      db,
      ai,
      imagery: createMaaametOrthophoto(),
      sessions: sdkSessions(new Anthropic()),
      roofData: createRoofDataProvider(config, db),
      log,
      photos: photoStorage,
      ...(config.oblique
        ? {
            oblique: {
              client: createFotoladuClient(config.oblique),
              retentionMonths: config.retentionMonths,
            },
          }
        : {}),
      ...(ai.mode === 'auto' ? { onPhotosMissed: autoRefineForPhotos(db, { queue, ai }, log) } : {}),
    }),
  );
}

await queue.start();
console.log(`worker: waiting for ${[MEASURE_ROOF_JOB, ...(ai ? [REFINE_ROOF_JOB] : [])].join(', ')} jobs`);

const shutdown = async (signal: string) => {
  console.log(`worker: shutting down (${signal})`);
  await queue.stop();
  await db.$disconnect();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

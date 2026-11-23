// Process entry point: load config, build the app, listen. BE-1.1.
import { buildApp } from './app';
import { ConfigError, loadConfig } from './config';
import { schedulePhotoRetention } from './modules/photos/service';
import { purgeExpiredObliquePhotos } from './oblique/find';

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

const app = await buildApp(config);

// AI-2: customer photos are deleted when RETENTION_MONTHS ends (now, then once a day)
if (config.databaseUrl !== null) {
  const stop = schedulePhotoRetention(app.db, app.photoStorage, app.log);
  app.addHook('onClose', async () => stop());
  // roadmap A: stored oblique photos go with the request's retention too (even when OBLIQUE_PHOTOS is
  // switched off later)
  const purgeOblique = () =>
    purgeExpiredObliquePhotos(app.db, app.photoStorage).then(
      (n) => {
        if (n > 0) app.log.info({ deleted: n }, 'oblique retention: expired photos deleted');
      },
      (err: unknown) => app.log.warn({ err: String(err) }, 'oblique retention failed'),
    );
  void purgeOblique();
  const obliqueTimer = setInterval(() => void purgeOblique(), 24 * 60 * 60 * 1000);
  obliqueTimer.unref();
  app.addHook('onClose', async () => clearInterval(obliqueTimer));
}

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ host: config.host, port: config.port });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}

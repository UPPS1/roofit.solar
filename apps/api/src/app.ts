// buildApp: the Fastify application without listening (testable with app.inject()). BE-1.1.
import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { CONTRACT_VERSION } from '@roofit/contracts';
import type { Config } from './config';
import { contractPlugin } from './plugins/contract';
import { dbPlugin } from './plugins/db';
import { docsPlugin } from './plugins/docs';
import { errorHandlerPlugin } from './plugins/errors';
import { addressRoutes } from './modules/addresses/routes';
import { authRoutes } from './modules/auth/routes';
import { layoutRoutes } from './modules/layouts/routes';
import { productRoutes } from './modules/products/routes';
import { createProductionEstimator } from './providers/production';
import { authPlugin } from './plugins/auth';
import { buildingRoutes } from './modules/buildings/routes';
import { healthRoutes } from './modules/health/routes';
import { adminRoofRequestRoutes } from './modules/roof-requests/admin-routes';
import { roofRequestRoutes } from './modules/roof-requests/routes';
import { queuePlugin, type QueuePluginOptions } from './plugins/queue';
import { refinementRoutes } from './modules/refinements/routes';
import { facadeRoutes } from './facade/routes';
import { knownBuildingRoutes } from './showcase/routes';
import { photoRoutes } from './modules/photos/routes';
import { obliqueRoutes } from './modules/oblique/routes';
import { autoRefineForPhotos } from './modules/refinements/service';
import { createLod2Repo } from './lod2/repo';
import { LOD2_EMPTY_WARNING } from './lod2/paths';
import { createLocalPhotoStorage, type PhotoStorage } from './storage/photo-storage';

/** Personal data is never written to the logs (AGENTS.md, BE-1.1). */
export const LOG_REDACT_PATHS = [
  'req.url', // Query strings contain public access tokens and address searches.
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'contact',
  '*.contact',
  'email',
  '*.email',
  '*.*.email',
  'password',
  '*.password',
  '*.*.password',
  'phone',
  '*.phone',
];

const REQUEST_ID = /^[A-Za-z0-9._-]{8,128}$/;

export type BuildAppOptions = {
  /** Extra Fastify logger options, e.g. a stream in tests. */
  logger?: FastifyServerOptions['logger'];
  /**
   * Register the feature routes. Tests of the plugins themselves set this to false and register
   * their own handler for a contract operation, which would otherwise collide with the real route.
   */
  featureRoutes?: boolean;
  /** Tests replace the AI refiner's Managed Agents client and orthophoto service (AI-1). */
  refiner?: QueuePluginOptions['refiner'];
  /** Customer photos (CC-7); default: the local directory PHOTO_STORAGE_DIR. Tests use memory. */
  photoStorage?: PhotoStorage;
};

export async function buildApp(config: Config, opts: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger ?? {
      level: config.logLevel,
      redact: { paths: LOG_REDACT_PATHS, censor: '[redacted]' },
    },
    requestIdHeader: false,
    requestIdLogLabel: 'requestId',
    // reuse a well-formed incoming X-Request-Id (from the web proxy), otherwise a new UUID
    genReqId: (req) => {
      const incoming = req.headers['x-request-id'];
      return typeof incoming === 'string' && REQUEST_ID.test(incoming) ? incoming : randomUUID();
    },
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
    // every documented request body is small; a bigger one is refused before it is parsed (BE-4.5)
    bodyLimit: 16 * 1024,
  });

  app.decorate('config', config);
  app.decorate('photoStorage', opts.photoStorage ?? createLocalPhotoStorage(config.photoStorageDir));
  app.addHook('onRequest', async (req, reply) => {
    reply.header('x-request-id', req.id);
  });

  await app.register(errorHandlerPlugin);
  // No database in a test that does not need one (`DATABASE_URL` unset); `app.db` is then absent.
  if (config.databaseUrl !== null) {
    await app.register(dbPlugin);
    await app.register(queuePlugin, opts.refiner ? { refiner: opts.refiner } : {});
    await app.register(authPlugin);
  }
  app.log.info({ geocoder: config.geocoder, buildings: config.buildings }, 'address and building sources');
  if (config.buildings === 'lod2' && config.databaseUrl !== null) {
    const count = await createLod2Repo(app.db).count();
    if (count === 0) app.log.warn(LOD2_EMPTY_WARNING);
    else app.log.info({ count }, 'LOD2 buildings available');
  }
  await app.register(contractPlugin, { mode: config.contractValidation });
  if (config.env !== 'production') await app.register(docsPlugin);

  if (opts.featureRoutes !== false) {
    await app.register(healthRoutes, { version: CONTRACT_VERSION });
    await app.register(addressRoutes);
    await app.register(buildingRoutes);
    if (config.databaseUrl !== null) {
      await app.register(roofRequestRoutes, { queue: app.queue });
      await app.register(authRoutes);
      await app.register(productRoutes);
      await app.register(layoutRoutes, { production: createProductionEstimator(config) });
      await app.register(adminRoofRequestRoutes, { queue: app.queue });
      await app.register(refinementRoutes);
      const { ai } = config;
      await app.register(photoRoutes, {
        storage: app.photoStorage,
        ...(ai?.mode === 'auto'
          ? { onUploaded: autoRefineForPhotos(app.db, { queue: app.queue, ai }, app.log) }
          : {}),
      });
      // CC-11: oblique aerial photos for staff (stored photos are listed even when OBLIQUE_PHOTOS is off)
      await app.register(obliqueRoutes, { storage: app.photoStorage });
      await app.register(facadeRoutes);
      await app.register(knownBuildingRoutes);
    }
  }
  return app;
}

declare module 'fastify' {
  interface FastifyInstance {
    config: Config;
    photoStorage: PhotoStorage;
  }
}

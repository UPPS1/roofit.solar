// AI refinements of a roof request (AI-1, CC-6). Staff only: the contract plugin checks the session.
//   GET  /v1/admin/roof-requests/{requestId}/refinements — newest first
//   POST /v1/admin/roof-requests/{requestId}/refinements — queue a refinement → 202
// AI reviews on the building step (CC-8), public:
//   GET  /v1/buildings/{buildingId}/refinements — newest first
//   POST /v1/buildings/{buildingId}/refinements — queue (or reuse) a review → 202
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { TooManyRequestsError } from '../../errors';
import { createRateLimiter } from '../../lib/rate-limit';
import { createRoofDataProvider } from '../../providers/roof-data';
import { createBuildingRefinementService } from './building-service';
import { createRefinementService } from './service';

/** CC-8: public starts per IP (each new review costs); listing is polled while one runs. */
const START_LIMIT = { limit: 3, windowMs: 60 * 60_000 };
const LIST_LIMIT = { limit: 120, windowMs: 60_000 };

export async function refinementRoutes(app: FastifyInstance) {
  const service = createRefinementService(app.db, { queue: app.queue, ai: app.config.ai });

  app.operation('listRoofRefinements', async (req) => {
    const { requestId } = req.params as { requestId: string };
    return { items: await service.list(requestId) };
  });

  app.operation('startRoofRefinement', async (req, reply) => {
    const { requestId } = req.params as { requestId: string };
    const refinement = await service.start(requestId);
    return reply.status(202).send(refinement);
  });

  const building = createBuildingRefinementService(app.db, {
    queue: app.queue,
    ai: app.config.ai,
    roofData: createRoofDataProvider(app.config, app.db),
    photoStorage: app.photoStorage,
  });
  const startLimiter = createRateLimiter(START_LIMIT);
  const listLimiter = createRateLimiter(LIST_LIMIT);
  const limit = (limiter: ReturnType<typeof createRateLimiter>, req: FastifyRequest) => {
    const rate = limiter.check(req.ip);
    if (!rate.allowed) throw new TooManyRequestsError(rate.retryAfterSeconds, 'Too many AI review requests');
  };

  app.operation('listBuildingRefinements', async (req) => {
    limit(listLimiter, req);
    const { buildingId } = req.params as { buildingId: string };
    return { items: await building.list(buildingId) };
  });

  app.operation('startBuildingRefinement', async (req, reply) => {
    limit(startLimiter, req);
    const { buildingId } = req.params as { buildingId: string };
    const body = (req.body ?? {}) as { photoIds?: string[] };
    return reply.status(202).send(await building.start(buildingId, body.photoIds ?? []));
  });
}

// GET /v1/buildings (operationId findBuildings). BE-3.3.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { TooManyRequestsError, UpstreamError } from '../../errors';
import { createRateLimiter } from '../../lib/rate-limit';
import { type BuildingProvider, createBuildingProvider } from '../../providers/buildings';

const RATE_LIMIT = { limit: 30, windowMs: 60_000 };

export type BuildingRoutesOptions = { provider?: BuildingProvider };

export async function buildingRoutes(app: FastifyInstance, opts: BuildingRoutesOptions = {}) {
  const provider =
    opts.provider ?? createBuildingProvider(app.config, app.hasDecorator('db') ? app.db : undefined);
  const limiter = createRateLimiter(RATE_LIMIT);

  app.operation('findBuildings', async (req: FastifyRequest) => {
    const { lat, lng, radiusM = 50 } = req.query as { lat: number; lng: number; radiusM?: number };

    const rate = limiter.check(req.ip);
    if (!rate.allowed) throw new TooManyRequestsError(rate.retryAfterSeconds, 'Too many building searches');

    try {
      return { items: await provider.near(lat, lng, radiusM) };
    } catch (err) {
      if (err instanceof UpstreamError) throw err;
      throw new UpstreamError(`Building source ${provider.name} failed: ${String(err)}`);
    }
  });
}

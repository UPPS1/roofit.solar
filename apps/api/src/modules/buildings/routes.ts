// GET /v1/buildings (operationId findBuildings). BE-3.3.
// GET /v1/buildings/{buildingId}/roof, POST /v1/buildings/{buildingId}/layout: roof preview (CC-5).
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { LayoutParams } from '@roofit/contracts';
import { TooManyRequestsError, UpstreamError } from '../../errors';
import { createRateLimiter } from '../../lib/rate-limit';
import { type BuildingProvider, createBuildingProvider } from '../../providers/buildings';
import { createProductionEstimator } from '../../providers/production';
import { createRoofDataProvider } from '../../providers/roof-data';
import { createRoofPreviewService } from './roof-preview';

const RATE_LIMIT = { limit: 30, windowMs: 60_000 };
/** Roof previews: a customer clicks through the candidates and tries layout parameters. */
const PREVIEW_RATE_LIMIT = { limit: 60, windowMs: 60_000 };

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

  // The preview measures with the roof data provider and needs products, both from the database.
  if (!app.hasDecorator('db')) return;
  const preview = createRoofPreviewService({
    db: app.db,
    roofData: createRoofDataProvider(app.config, app.db),
    production: createProductionEstimator(app.config),
  });
  const previewLimiter = createRateLimiter(PREVIEW_RATE_LIMIT);
  const checkPreview = (req: FastifyRequest) => {
    const rate = previewLimiter.check(req.ip);
    if (!rate.allowed) throw new TooManyRequestsError(rate.retryAfterSeconds, 'Too many roof previews');
  };

  app.operation('getBuildingRoof', async (req: FastifyRequest) => {
    checkPreview(req);
    const { buildingId } = req.params as { buildingId: string };
    return preview.roof(buildingId);
  });

  app.operation('previewBuildingLayout', async (req: FastifyRequest) => {
    checkPreview(req);
    const { buildingId } = req.params as { buildingId: string };
    return preview.layout(buildingId, req.body as LayoutParams);
  });
}

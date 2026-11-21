// POST /v1/admin/roof-requests/{requestId}/layout (BE-6.3). Staff only: the contract plugin checks the session.
import type { FastifyInstance } from 'fastify';
import type { LayoutParams } from '@roofit/contracts';
import type { ProductionEstimator } from '../../providers/production';
import { createLayoutService } from './service';

export type LayoutRoutesOptions = { production: ProductionEstimator };

export async function layoutRoutes(app: FastifyInstance, opts: LayoutRoutesOptions) {
  const service = createLayoutService(app.db, opts);
  app.operation('recomputeLayout', async (req) => {
    const { requestId } = req.params as { requestId: string };
    return service.recompute(requestId, req.body as LayoutParams);
  });
}

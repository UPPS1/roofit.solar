// AI refinements of a roof request (AI-1, CC-6). Staff only: the contract plugin checks the session.
//   GET  /v1/admin/roof-requests/{requestId}/refinements — newest first
//   POST /v1/admin/roof-requests/{requestId}/refinements — queue a refinement → 202
import type { FastifyInstance } from 'fastify';
import { createRefinementService } from './service';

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
}

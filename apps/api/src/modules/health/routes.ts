// GET /health (operationId getHealth).
import type { FastifyInstance } from 'fastify';

export async function healthRoutes(app: FastifyInstance, opts: { version: string }) {
  app.operation('getHealth', async () => ({ status: 'ok' as const, version: opts.version }));
}

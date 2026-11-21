// GET /v1/products (BE-6.3): the active products from the database.
import type { FastifyInstance } from 'fastify';
import { toProduct } from './mapper';
import { createProductRepo } from './repo';

export async function productRoutes(app: FastifyInstance) {
  const repo = createProductRepo(app.db);
  app.operation('listProducts', async () => ({ items: (await repo.listActive()).map(toProduct) }));
}

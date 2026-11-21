// Swagger UI at /docs, showing the contract itself (static mode): every endpoint, even before it is implemented.
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import { openapiDocument } from '@roofit/contracts';

export const docsPlugin = fp(async (app: FastifyInstance) => {
  await app.register(swagger, {
    mode: 'static',
    specification: { document: openapiDocument as never },
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });
});

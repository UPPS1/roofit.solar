// Skeleton from 0.2. BE-1.1 splits this into app.ts (buildApp, testable) + server.ts + config.ts.
import Fastify from 'fastify';

const port = Number(process.env.PORT ?? 4000);

const app = Fastify({ logger: true });

app.get('/health', async () => ({ status: 'ok' }));

try {
  await app.listen({ port, host: '0.0.0.0' });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}

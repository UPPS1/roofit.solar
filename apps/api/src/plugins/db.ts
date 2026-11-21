// Makes the database available to the routes as `app.db` and closes it with the app (BE-2.3).
import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import { type Db, createDb } from '../db';

export const dbPlugin = fp(async (app: FastifyInstance) => {
  const connection = createDb(app.config);
  app.decorate('db', connection as Db);
  app.addHook('onClose', async () => {
    await connection.$disconnect();
  });
});

declare module 'fastify' {
  interface FastifyInstance {
    /** The repositories take this (`createRoofRequestRepo(app.db)`). */
    db: Db;
  }
}

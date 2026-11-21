// Prisma client (BE-2.1). One instance per process, created from the validated config.
//
// Prisma 7 talks to Postgres through a driver adapter, so the connection string comes from
// `Config.databaseUrl` and not from `schema.prisma`. `prisma.config.ts` configures the CLI.
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from './generated/prisma/client';
import type { Config } from './config';

// `Prisma.DbNull` writes SQL NULL into a nullable JSON column (a plain `null` is not accepted).
export { Prisma, PrismaClient };

/** Thrown when the database is used although no `DATABASE_URL` is configured (only possible in tests). */
export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super('DATABASE_URL is not set: this code path needs a database');
    this.name = 'DatabaseNotConfiguredError';
  }
}

export type Db = PrismaClient;

/**
 * Creates a client. The caller owns it and closes it with `await db.$disconnect()`
 * (the API does that in `app.onClose`, BE-2.3).
 */
export function createDb(config: Config): Db {
  if (config.databaseUrl === null) throw new DatabaseNotConfiguredError();
  const adapter = new PrismaPg({ connectionString: config.databaseUrl });
  return new PrismaClient({ adapter });
}

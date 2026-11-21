// Isolated test database (BE-2.3).
//
// The tests run against their own database (`roofit_test` by default, never the development one).
// `test/global-setup.ts` creates it and applies the migrations once per run; every test then runs
// inside a transaction that is always rolled back, so tests never see each other's rows and the
// order in which they run does not matter.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';
import type { Db, DbConnection } from '../../src/db';

/**
 * The test database URL: `TEST_DATABASE_URL`, else `DATABASE_URL` with `_test` appended to the
 * database name (so CI, which sets `DATABASE_URL`, needs no extra configuration).
 */
export function testDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (env.TEST_DATABASE_URL) return env.TEST_DATABASE_URL;
  const base = env.DATABASE_URL ?? 'postgresql://roofit:roofit@localhost:5432/roofit';
  const url = new URL(base);
  const name = url.pathname.replace(/^\//, '') || 'roofit';
  url.pathname = `/${name.endsWith('_test') ? name : `${name}_test`}`;
  return url.toString();
}

/** A client against the test database. The caller closes it with `$disconnect()`. */
export function createTestDb(): DbConnection {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
}

const ROLLBACK = Symbol('rollback');

/**
 * Runs `fn` in a transaction and rolls it back afterwards, so nothing is left behind.
 * Note: code under test must use the `db` handed to it, not a client of its own.
 */
export async function withRollback<T>(db: DbConnection, fn: (tx: Db) => Promise<T>): Promise<T> {
  let result: T;
  try {
    await db.$transaction(async (tx) => {
      result = await fn(tx);
      throw ROLLBACK;
    });
  } catch (err) {
    if (err !== ROLLBACK) throw err;
  }
  return result!;
}

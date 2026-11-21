// Vitest global setup (BE-2.3): create the test database, apply the migrations and seed the
// fixtures once per run. Needs a running Postgres (see apps/api/HANDOFF.md §4, or `pnpm db:up`).
//
// The seed is committed, so read-only tests can use it; tests that write run inside a transaction
// that is rolled back (`withRollback`), so they never change what the next test sees.
import { execFileSync } from 'node:child_process';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { seed } from '../src/seed';
import { createTestDb, testDatabaseUrl } from './helpers/db';

export default async function setup(): Promise<void> {
  const url = new URL(testDatabaseUrl());
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));

  await createTestDatabase(url, database);

  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, DATABASE_URL: url.toString() },
    stdio: 'pipe',
  });

  const db = createTestDb();
  try {
    await seed(db);
  } finally {
    await db.$disconnect();
  }
}

/** Connects to the maintenance database and creates the test database unless it already exists. */
async function createTestDatabase(url: URL, database: string): Promise<void> {
  const maintenance = new URL(url);
  maintenance.pathname = '/postgres';
  const admin = new PrismaClient({ adapter: new PrismaPg({ connectionString: maintenance.toString() }) });
  try {
    const existing = await admin.$queryRaw<
      { one: number }[]
    >`SELECT 1 AS one FROM pg_database WHERE datname = ${database}`;
    // CREATE DATABASE takes no bound parameters; the name comes from our own configuration
    if (existing.length === 0)
      await admin.$executeRawUnsafe(`CREATE DATABASE "${database.replace(/"/g, '""')}"`);
  } catch (err) {
    throw new Error(
      `BE-2.3: cannot prepare the test database at ${url.host}. Start Postgres (pnpm db:up, or see ` +
        `apps/api/HANDOFF.md §4) or point TEST_DATABASE_URL at another database.\n${String(err)}`,
    );
  } finally {
    await admin.$disconnect();
  }
}

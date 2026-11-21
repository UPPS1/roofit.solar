// BE-2.2: the seed maps the contract fixtures onto database rows and is idempotent.
// Every write is an upsert keyed by a unique column, which is what makes a second run a no-op;
// the DB-backed check (`pnpm db:seed` twice, row counts unchanged) runs against Postgres.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Db } from '../../src/db';
import { seedProducts, seedRequests, seedStaff } from '../../src/seed';

const require = createRequire(import.meta.url);
const fixturesDir = dirname(require.resolve('@roofit/contracts/fixtures/products.json'));
const fixture = <T>(...p: string[]): T => JSON.parse(readFileSync(join(fixturesDir, ...p), 'utf8')) as T;

type Call = {
  model: string;
  where: Record<string, unknown>;
  create: Record<string, unknown>;
  update: Record<string, unknown>;
};

/** A stand-in for the Prisma client that records the upserts instead of writing them. */
function recordingDb(): { db: Db; calls: Call[] } {
  const calls: Call[] = [];
  const model = (name: string) => ({
    upsert: (args: {
      where: Record<string, unknown>;
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    }) => {
      calls.push({ model: name, ...args });
      return Promise.resolve(args.create);
    },
  });
  const db = {
    product: model('product'),
    user: model('user'),
    roofRequest: model('roofRequest'),
    roofMeasurement: model('roofMeasurement'),
    panelLayout: model('panelLayout'),
  } as unknown as Db;
  return { db, calls };
}

const of = (calls: Call[], model: string) => calls.filter((c) => c.model === model);

describe('seed (BE-2.2)', () => {
  it('upserts every product from the fixtures', async () => {
    const { db, calls } = recordingDb();
    const products = fixture<{ id: string; name: string; powerWp: number }[]>('products.json');

    await expect(seedProducts(db)).resolves.toBe(products.length);
    expect(of(calls, 'product').map((c) => c.where)).toEqual(products.map((p) => ({ id: p.id })));
    expect(of(calls, 'product')[0]!.create).toMatchObject({ name: products[0]!.name, active: true });
  });

  it('seeds the fixture staff and adds the admin from the environment', async () => {
    const { db, calls } = recordingDb();
    const staff = fixture<{ id: string; email: string }[]>('staff.json');

    const seeded = await seedStaff(db, 'uus.admin@roofit.solar', 'secret-password');
    expect(seeded).toEqual([...staff.map((u) => u.email.toLowerCase()), 'uus.admin@roofit.solar']);
    // the fixture users are keyed by their fixed id, the extra admin by email
    expect(of(calls, 'user').map((c) => c.where)).toEqual([
      ...staff.map((u) => ({ id: u.id })),
      { email: 'uus.admin@roofit.solar' },
    ]);
  });

  it('gives only the configured admin a usable password', async () => {
    const { db, calls } = recordingDb();
    const staff = fixture<{ email: string }[]>('staff.json');
    const adminEmail = staff[0]!.email.toLowerCase();

    await seedStaff(db, adminEmail, 'secret-password');
    const [admin, other] = of(calls, 'user');
    // argon2id hashes, so the password is never stored in clear text
    expect(admin!.update.passwordHash).toMatch(/^\$argon2id\$/);
    expect(admin!.update.passwordHash).not.toContain('secret-password');
    // the other fixture user gets a hash that no password matches, and keeps it on a re-run
    expect(other!.create.passwordHash).toMatch(/^\$argon2id\$/);
    expect(other!.update.passwordHash).toBeUndefined();
  });

  it('seeds no password at all when the environment sets none', async () => {
    const { db, calls } = recordingDb();
    await seedStaff(db, null, null);
    for (const c of of(calls, 'user')) expect(c.update.passwordHash).toBeUndefined();
  });

  it('seeds every request fixture with its measurement and layout', async () => {
    const { db, calls } = recordingDb();
    const counts = await seedRequests(db);

    expect(counts).toEqual({ requests: 10, measurements: 6, layouts: 6 });
    expect(of(calls, 'roofRequest')).toHaveLength(10);
    // a layout belongs to the measurement of the same request and is the current one
    for (const l of of(calls, 'panelLayout')) {
      expect(l.create).toMatchObject({ isCurrent: true });
      expect(l.create.measurementId).toBeTypeOf('string');
    }
  });

  it('stores only the hash of the public status token', async () => {
    const { db, calls } = recordingDb();
    const tokens = fixture<Record<string, string>>('request-tokens.json');
    await seedRequests(db);

    for (const c of of(calls, 'roofRequest')) {
      const id = (c.where as { id: string }).id;
      const token = tokens[id]!;
      expect(c.create.publicTokenHash).toBe(createHash('sha256').update(token).digest('hex'));
      // the token itself is never written
      expect(JSON.stringify(c.create)).not.toContain(token);
    }
  });

  it('writes every row as an upsert on a unique key, so a second run changes nothing', async () => {
    const { db, calls } = recordingDb();
    await seedProducts(db);
    await seedStaff(db, null, null);
    await seedRequests(db);

    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      expect(Object.keys(c.where), c.model).toHaveLength(1);
      expect(['id', 'email']).toContain(Object.keys(c.where)[0]);
    }
  });
});

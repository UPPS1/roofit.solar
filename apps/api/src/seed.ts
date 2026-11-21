// Database seed (BE-2.2). `pnpm db:seed`.
//
// The data comes from the contract fixtures (packages/contracts/fixtures), so the mock data the
// frontend develops against and the data in the real database are the same — the fixture status
// tokens work against the real API too. The seed is idempotent: every record is upserted by its
// fixed id, so running it twice creates no duplicates.
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { hash as argon2Hash } from '@node-rs/argon2';
import type { PanelLayout, Product, RoofRequestDetail, StaffUser } from '@roofit/contracts';
import { loadConfig } from './config';
import { type Db, Prisma, createDb } from './db';

/** A request fixture is a `RoofRequestDetail` plus the current layout, if it has one. */
type RequestFixture = RoofRequestDetail & { layout?: PanelLayout | null };

const require = createRequire(import.meta.url);
const fixturesDir = dirname(require.resolve('@roofit/contracts/fixtures/products.json'));

const readFixture = <T>(...parts: string[]): T =>
  JSON.parse(readFileSync(join(fixturesDir, ...parts), 'utf8')) as T;

/** The public status token is only ever stored as a hash (BE-4.1). */
const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

export async function seedProducts(db: Db): Promise<number> {
  const products = readFixture<Product[]>('products.json');
  for (const p of products) {
    const data = { name: p.name, widthM: p.widthM, lengthM: p.lengthM, powerWp: p.powerWp, active: true };
    await db.product.upsert({ where: { id: p.id }, create: { id: p.id, ...data }, update: data });
  }
  return products.length;
}

/**
 * Staff users from the fixtures (so that admin fixtures and the database agree) and the admin user
 * from the environment. Fixture users have no password: they cannot log in until
 * `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` give one of them a password.
 */
export async function seedStaff(
  db: Db,
  adminEmail: string | null,
  adminPassword: string | null,
): Promise<string[]> {
  const staff = readFixture<StaffUser[]>('staff.json');
  const seeded: string[] = [];
  const passwordHash = adminPassword === null ? null : await argon2Hash(adminPassword);
  // A valid argon2 hash of a random secret: login fails cleanly instead of erroring on an empty hash.
  const unusableHash = await argon2Hash(randomBytes(32).toString('hex'));

  for (const u of staff) {
    const email = u.email.toLowerCase();
    const isAdmin = adminEmail !== null && email === adminEmail;
    const data = {
      email,
      name: u.name,
      role: u.role,
      // only overwrite the password when this seed run sets one for this user
      ...(isAdmin && passwordHash !== null ? { passwordHash } : {}),
    };
    await db.user.upsert({
      where: { id: u.id },
      create: {
        id: u.id,
        ...data,
        passwordHash: isAdmin && passwordHash !== null ? passwordHash : unusableHash,
      },
      update: data,
    });
    seeded.push(email);
  }

  // an admin that is not one of the fixture users
  if (adminEmail !== null && passwordHash !== null && !seeded.includes(adminEmail)) {
    const data = { name: 'Seed Admin', role: 'admin' as const, passwordHash };
    await db.user.upsert({
      where: { email: adminEmail },
      create: { email: adminEmail, ...data },
      update: data,
    });
    seeded.push(adminEmail);
  }
  return seeded;
}

export async function seedRequests(
  db: Db,
): Promise<{ requests: number; measurements: number; layouts: number }> {
  const tokens = readFixture<Record<string, string>>('request-tokens.json');
  const files = readdirSync(join(fixturesDir, 'requests'))
    .filter((f) => f.endsWith('.json'))
    .sort();
  const counts = { requests: 0, measurements: 0, layouts: 0 };

  for (const file of files) {
    const r = readFixture<RequestFixture>('requests', file);
    const token = tokens[r.id];
    if (token === undefined) throw new Error(`${file}: no token for request ${r.id} in request-tokens.json`);

    const { address, contact, consent, measurement, layout, ...rest } = r;
    const data = {
      address,
      buildingId: rest.buildingId ?? null,
      contact,
      contactEmail: contact.email.toLowerCase(),
      notes: rest.notes ?? null,
      consent,
      measurementStatus: rest.measurementStatus,
      measurementError: rest.measurementError ?? Prisma.DbNull,
      salesStatus: rest.salesStatus,
      internalNotes: rest.internalNotes ?? null,
      publicTokenHash: sha256(token),
      createdAt: new Date(rest.createdAt),
      updatedAt: new Date(rest.updatedAt),
    };
    await db.roofRequest.upsert({ where: { id: r.id }, create: { id: r.id, ...data }, update: data });
    counts.requests += 1;

    if (measurement) {
      const { id, measuredAt, ...m } = measurement;
      const mData = { requestId: r.id, measuredAt: new Date(measuredAt), ...m, raw: Prisma.DbNull };
      await db.roofMeasurement.upsert({ where: { id }, create: { id, ...mData }, update: mData });
      counts.measurements += 1;

      if (layout) {
        const { id: layoutId, createdAt, ...l } = layout;
        const lData = {
          requestId: r.id,
          measurementId: id,
          productId: l.productId,
          params: l.params,
          panels: l.panels,
          perFacet: l.perFacet,
          totals: l.totals,
          production: l.production,
          isCurrent: true,
          createdAt: new Date(createdAt),
        };
        await db.panelLayout.upsert({
          where: { id: layoutId },
          create: { id: layoutId, ...lData },
          update: lData,
        });
        counts.layouts += 1;
      }
    }
  }
  return counts;
}

export type SeedCounts = {
  products: number;
  staff: number;
  requests: number;
  measurements: number;
  layouts: number;
};

/** Seeds everything into `db`. The caller owns the connection. */
export async function seed(
  db: Db,
  admin: { email: string | null; password: string | null } = { email: null, password: null },
): Promise<SeedCounts> {
  const products = await seedProducts(db);
  const staff = await seedStaff(db, admin.email, admin.password);
  const { requests, measurements, layouts } = await seedRequests(db);
  return { products, staff: staff.length, requests, measurements, layouts };
}

/** `pnpm db:seed` entry point: reads the configuration and the admin from the environment. */
export async function runSeed(): Promise<void> {
  const config = loadConfig();
  const db = createDb(config);
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase() || null;
  const password = process.env.SEED_ADMIN_PASSWORD?.trim() || null;

  if (email === null || password === null) {
    console.warn(
      'seed: SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD are not set — skipping the admin password, nobody can log in.',
    );
  }

  try {
    const c = await seed(db, { email, password });
    console.log(
      `seed: ${c.products} products, ${c.staff} staff users, ${c.requests} requests ` +
        `(${c.measurements} measurements, ${c.layouts} layouts)`,
    );
  } finally {
    await db.$disconnect();
  }
}

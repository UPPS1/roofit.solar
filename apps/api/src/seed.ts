// Database seed (BE-2.2). `pnpm db:seed`.
//
// Seeds only what the app cannot run without: the product catalog (src/data/products.json; the layout
// needs at least one panel) and the admin user from the environment. The seed is idempotent: every
// record is upserted by a unique key, so running it twice creates no duplicates.
import { readFileSync } from 'node:fs';
import { hash as argon2Hash } from '@node-rs/argon2';
import type { Product } from '@roofit/contracts';
import { loadConfig } from './config';
import { type Db, createDb } from './db';

const productsFile = new URL('./data/products.json', import.meta.url);

export async function seedProducts(db: Db): Promise<number> {
  const products = JSON.parse(readFileSync(productsFile, 'utf8')) as Product[];
  for (const p of products) {
    const data = { name: p.name, widthM: p.widthM, lengthM: p.lengthM, powerWp: p.powerWp, active: true };
    await db.product.upsert({ where: { id: p.id }, create: { id: p.id, ...data }, update: data });
  }
  return products.length;
}

/** The admin user from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`; nothing when either is missing. */
export async function seedAdmin(db: Db, email: string | null, password: string | null): Promise<number> {
  if (email === null || password === null) return 0;
  const passwordHash = await argon2Hash(password);
  await db.user.upsert({
    where: { email },
    create: { email, name: 'Admin', role: 'admin', passwordHash },
    update: { passwordHash, role: 'admin' },
  });
  return 1;
}

export type SeedCounts = { products: number; staff: number };

/** Seeds everything into `db`. The caller owns the connection. */
export async function seed(
  db: Db,
  admin: { email: string | null; password: string | null } = { email: null, password: null },
): Promise<SeedCounts> {
  const products = await seedProducts(db);
  const staff = await seedAdmin(db, admin.email, admin.password);
  return { products, staff };
}

/** `pnpm db:seed` entry point: reads the configuration and the admin from the environment. */
export async function runSeed(): Promise<void> {
  const config = loadConfig();
  const db = createDb(config);
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase() || null;
  const password = process.env.SEED_ADMIN_PASSWORD?.trim() || null;

  if (email === null || password === null) {
    console.warn('seed: SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD are not set — no admin user, nobody can log in.');
  }

  try {
    const c = await seed(db, { email, password });
    console.log(`seed: ${c.products} products, ${c.staff} admin user`);
  } finally {
    await db.$disconnect();
  }
}

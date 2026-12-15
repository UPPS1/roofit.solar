// Production seed (INT-5.2, SEED_MODE=production): only what the app cannot run without.
// - products from the API's product catalog (the layout needs at least one panel)
// - the admin user from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD
// The image copies this file to apps/api/.deploy/, so the imports resolve against apps/api.
import { loadConfig } from '../src/config';
import { createDb } from '../src/db';
import { seedAdmin, seedProducts } from '../src/seed';

const db = createDb(loadConfig());
try {
  const products = await seedProducts(db);

  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase() || null;
  const password = process.env.SEED_ADMIN_PASSWORD?.trim() || null;
  const admins = await seedAdmin(db, email, password);
  if (admins === 0) console.warn('seed: SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set, no admin user');

  console.log(`seed (production): ${products} products, admin ${admins > 0 ? email : '-'}`);
} finally {
  await db.$disconnect();
}

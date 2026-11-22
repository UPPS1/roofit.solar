// Production seed (INT-5.2, SEED_MODE=production): only what the app cannot run without.
// - products from the contract fixtures (the layout needs at least one panel)
// - the admin user from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD
// - removes the demo data an earlier `SEED_MODE=demo` run created: the fixture requests (with their
//   measurements, layouts and photos, by cascade) and the fixture staff users
// The image copies this file to apps/api/.deploy/, so the imports resolve against apps/api.
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { hash } from '@node-rs/argon2';
import { loadConfig } from '../src/config';
import { createDb } from '../src/db';
import { seedProducts } from '../src/seed';

const require = createRequire(import.meta.url);
const fixtures = dirname(require.resolve('@roofit/contracts/fixtures/products.json'));
const read = <T>(...parts: string[]): T => JSON.parse(readFileSync(join(fixtures, ...parts), 'utf8')) as T;

const db = createDb(loadConfig());
try {
  const products = await seedProducts(db);

  const demoRequestIds = readdirSync(join(fixtures, 'requests'))
    .filter((f) => f.endsWith('.json'))
    .map((f) => read<{ id: string }>('requests', f).id);
  const removedRequests = await db.roofRequest.deleteMany({ where: { id: { in: demoRequestIds } } });

  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase() || null;
  const password = process.env.SEED_ADMIN_PASSWORD?.trim() || null;
  const demoStaff = read<{ id: string; email: string }[]>('staff.json').filter(
    (u) => u.email.toLowerCase() !== email,
  );
  const removedStaff = await db.user.deleteMany({ where: { id: { in: demoStaff.map((u) => u.id) } } });

  if (email !== null && password !== null) {
    const passwordHash = await hash(password);
    await db.user.upsert({
      where: { email },
      create: { email, name: 'Admin', role: 'admin', passwordHash },
      update: { passwordHash, role: 'admin' },
    });
  } else {
    console.warn('seed: SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set, no admin user');
  }
  console.log(
    `seed (production): ${products} products, admin ${email ?? '-'}, ` +
      `removed ${removedRequests.count} demo requests and ${removedStaff.count} demo staff users`,
  );
} finally {
  await db.$disconnect();
}

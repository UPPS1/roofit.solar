// Prisma CLI configuration (Prisma 7). The CLI does not read .env itself: load the repo root .env if present.
import { defineConfig } from 'prisma/config';

try {
  process.loadEnvFile(new URL('../../.env', import.meta.url));
} catch {
  // no .env: use the environment as is (CI, production)
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // `prisma generate` needs no database; migrate/seed fail clearly if this is wrong
    url: process.env.DATABASE_URL ?? 'postgresql://roofit:roofit@localhost:5432/roofit',
  },
});

// Validated configuration from environment variables (BE-1.1). See .env.example.
import { z } from 'zod';

const bool = (fallback: boolean) =>
  z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => (v === undefined ? fallback : v === 'true' || v === '1'));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  WEB_ORIGIN: z.url().default('http://localhost:3000'),
  // Required outside tests (BE-2.1). Tests that do not touch the database may leave it unset.
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, 'must be a postgres:// or postgresql:// URL')
    .optional(),
  WORKER_INLINE: bool(false),
  GEOCODER: z.enum(['fixture', 'inads']).default('fixture'),
  BUILDINGS: z.enum(['fixture', 'lod2']).default('fixture'),
  PRODUCTION_ESTIMATOR: z.enum(['pvgis', 'simple']).default('pvgis'),
  PUBLIC_SUMMARY_ENABLED: bool(true),
  RETENTION_MONTHS: z.coerce.number().int().min(1).max(120).default(24),
  /** Response validation against the contract: `strict` fails the request (tests), `warn` only logs. */
  CONTRACT_VALIDATION: z.enum(['strict', 'warn', 'off']).optional(),
});

export type Config = {
  env: 'development' | 'test' | 'production';
  host: string;
  port: number;
  logLevel: z.infer<typeof schema>['LOG_LEVEL'];
  webOrigin: string;
  /** Always set outside tests; `null` only when `NODE_ENV=test` and the test needs no database. */
  databaseUrl: string | null;
  workerInline: boolean;
  geocoder: 'fixture' | 'inads';
  /** Source of building candidates and roof geometry: contract fixtures or imported LOD2 (BE-6.1). */
  buildings: 'fixture' | 'lod2';
  /** Annual production: PVGIS with the simple table as fallback, or the simple table only (BE-6.2). */
  productionEstimator: 'pvgis' | 'simple';
  publicSummaryEnabled: boolean;
  retentionMonths: number;
  contractValidation: 'strict' | 'warn' | 'off';
};

export class ConfigError extends Error {
  constructor(readonly issues: string[]) {
    super(`Invalid configuration:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

/** Parses and validates the environment. Throws `ConfigError` listing every problem. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  // empty strings mean "not set" (copied .env.example lines)
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ''));
  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    throw new ConfigError(parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`));
  }
  const c = parsed.data;
  // The API needs a database from BE-2 on. Tests opt out so that they do not need Postgres.
  if (c.DATABASE_URL === undefined && c.NODE_ENV !== 'test') {
    throw new ConfigError(['DATABASE_URL: is required (see .env.example)']);
  }
  return {
    env: c.NODE_ENV,
    host: c.HOST,
    port: c.PORT,
    logLevel: c.LOG_LEVEL,
    webOrigin: c.WEB_ORIGIN,
    databaseUrl: c.DATABASE_URL ?? null,
    workerInline: c.WORKER_INLINE,
    geocoder: c.GEOCODER,
    buildings: c.BUILDINGS,
    productionEstimator: c.PRODUCTION_ESTIMATOR,
    publicSummaryEnabled: c.PUBLIC_SUMMARY_ENABLED,
    retentionMonths: c.RETENTION_MONTHS,
    contractValidation: c.CONTRACT_VALIDATION ?? (c.NODE_ENV === 'production' ? 'warn' : 'strict'),
  };
}

// Validated configuration from environment variables (BE-1.1). See .env.example.
import { resolve } from 'node:path';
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
  // Code default is fixture so tests without env never hit the network or an empty LOD2 table.
  // Local .env.example is GEOCODER=inads BUILDINGS=lod2 (real houses after data:import-lod2).
  GEOCODER: z.enum(['fixture', 'inads']).default('fixture'),
  BUILDINGS: z.enum(['fixture', 'lod2']).default('fixture'),
  // 1 = recover eaves and canopies outside the ETAK wall from a cached LAZ tile and roofed areas.
  ROOF_COMPLETION: bool(false),
  // CC-16: eave overhangs from the building register (ehitisregister, public, no key). Off in tests.
  BUILDING_REGISTER: z.enum(['off', 'ehr']).default('off'),
  PRODUCTION_ESTIMATOR: z.enum(['pvgis', 'simple']).default('pvgis'),
  PUBLIC_SUMMARY_ENABLED: bool(true),
  RETENTION_MONTHS: z.coerce.number().int().min(1).max(120).default(24),
  /** AI-2: customer photos on local disk, relative to the API's working directory. */
  PHOTO_STORAGE_DIR: z.string().min(1).default('data/photos'),
  /** Response validation against the contract: `strict` fails the request (tests), `warn` only logs. */
  CONTRACT_VALIDATION: z.enum(['strict', 'warn', 'off']).optional(),
  // AI-1: the roof refiner agent (Claude Managed Agents). The SDK reads ANTHROPIC_API_KEY itself.
  AI_REFINEMENT: z.enum(['off', 'manual', 'auto']).default('off'),
  ANTHROPIC_API_KEY: z.string().optional(),
  AI_AGENT_ID: z.string().optional(),
  AI_ENVIRONMENT_ID: z.string().optional(),
  AI_BUDGET_CENTS: z.coerce.number().int().min(10).max(5000).default(300),
  AI_TIMEOUT_SECONDS: z.coerce.number().int().min(30).max(3600).default(600),
  /** CC-8: AI reviews started from the public building step, per day in total (each one costs). */
  AI_PUBLIC_DAILY_LIMIT: z.coerce.number().int().min(0).max(1000).default(20),
  // Roadmap A (ADR 0004): Maa- ja Ruumiamet oblique aerial photos from Fotoladu. Off by default.
  OBLIQUE_PHOTOS: bool(false),
  OBLIQUE_USER_AGENT: z.string().min(1).max(200).default('roofit.solar'),
  OBLIQUE_BASE_URL: z.url().default('https://fotoladu.maaruum.ee'),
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
  /** Recover roof outside the ETAK wall. Default off. */
  roofCompletion: boolean;
  /** Eave overhangs from the building register (`ehr`) or typical ones only (`off`). CC-16. */
  buildingRegister: { userAgent: string } | null;
  /** Annual production: PVGIS with the simple table as fallback, or the simple table only (BE-6.2). */
  productionEstimator: 'pvgis' | 'simple';
  publicSummaryEnabled: boolean;
  retentionMonths: number;
  /** Absolute directory of the customer photos (CC-7). */
  photoStorageDir: string;
  contractValidation: 'strict' | 'warn' | 'off';
  /**
   * AI roof refiner (AI-1). `null` when AI_REFINEMENT=off. `auto` runs after every measurement,
   * `manual` only when an employee starts it in the admin view.
   */
  ai: {
    mode: 'manual' | 'auto';
    agentId: string;
    environmentId: string;
    budgetCents: number;
    timeoutMs: number;
    /** CC-8: reviews from the public building step per day, in total. */
    publicDailyLimit: number;
  } | null;
  /**
   * Oblique aerial photos (roadmap A, ADR 0004). `null` when OBLIQUE_PHOTOS is off: nothing talks to
   * Fotoladu, the CLI refuses too.
   */
  oblique: { userAgent: string; baseUrl: string } | null;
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
  if (c.AI_REFINEMENT !== 'off') {
    const missing = (['ANTHROPIC_API_KEY', 'AI_AGENT_ID', 'AI_ENVIRONMENT_ID'] as const).filter(
      (k) => c[k] === undefined,
    );
    if (missing.length > 0) {
      throw new ConfigError(
        missing.map((k) => `${k}: is required when AI_REFINEMENT=${c.AI_REFINEMENT} (see .env.example)`),
      );
    }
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
    roofCompletion: c.ROOF_COMPLETION,
    buildingRegister: c.BUILDING_REGISTER === 'ehr' ? { userAgent: c.OBLIQUE_USER_AGENT } : null,
    productionEstimator: c.PRODUCTION_ESTIMATOR,
    publicSummaryEnabled: c.PUBLIC_SUMMARY_ENABLED,
    retentionMonths: c.RETENTION_MONTHS,
    photoStorageDir: resolve(c.PHOTO_STORAGE_DIR),
    contractValidation: c.CONTRACT_VALIDATION ?? (c.NODE_ENV === 'production' ? 'warn' : 'strict'),
    ai:
      c.AI_REFINEMENT === 'off'
        ? null
        : {
            mode: c.AI_REFINEMENT,
            agentId: c.AI_AGENT_ID!,
            environmentId: c.AI_ENVIRONMENT_ID!,
            budgetCents: c.AI_BUDGET_CENTS,
            timeoutMs: c.AI_TIMEOUT_SECONDS * 1000,
            publicDailyLimit: c.AI_PUBLIC_DAILY_LIMIT,
          },
    oblique: c.OBLIQUE_PHOTOS ? { userAgent: c.OBLIQUE_USER_AGENT, baseUrl: c.OBLIQUE_BASE_URL } : null,
  };
}

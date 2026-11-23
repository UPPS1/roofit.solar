import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../../src/config';

describe('loadConfig (BE-1.1)', () => {
  const DB_URL = 'postgresql://roofit:roofit@localhost:5432/roofit';

  it('documents GEOCODER=inads and BUILDINGS=lod2 as the local real-data pair', () => {
    // The defaults stay fixture, so a fresh clone runs without network or imported data; the comments
    // tell how to switch to real houses.
    const text = readFileSync(new URL('../../../../.env.example', import.meta.url), 'utf8');
    expect(text).toMatch(/^GEOCODER=fixture$/m);
    expect(text).toMatch(/^BUILDINGS=fixture$/m);
    expect(text).toMatch(/inads \+ lod2 finds real houses/);
    expect(text).toMatch(/data:import-lod2/);
  });

  it('has working defaults for local development', () => {
    const c = loadConfig({ DATABASE_URL: DB_URL });
    expect(c).toEqual(
      expect.objectContaining({
        env: 'development',
        port: 4000,
        host: '0.0.0.0',
        geocoder: 'fixture',
        databaseUrl: DB_URL,
        workerInline: false,
        publicSummaryEnabled: true,
        retentionMonths: 24,
        contractValidation: 'strict',
      }),
    );
  });

  it('parses the values from .env.example', () => {
    const c = loadConfig({
      PORT: '4100',
      WEB_ORIGIN: 'http://localhost:3000',
      DATABASE_URL: 'postgresql://roofit:roofit@localhost:5432/roofit',
      WORKER_INLINE: 'true',
      GEOCODER: 'inads',
      PUBLIC_SUMMARY_ENABLED: 'false',
      RETENTION_MONTHS: '12',
      SEED_ADMIN_EMAIL: '',
    });
    expect(c.port).toBe(4100);
    expect(c.databaseUrl).toBe('postgresql://roofit:roofit@localhost:5432/roofit');
    expect(c.workerInline).toBe(true);
    expect(c.geocoder).toBe('inads');
    expect(c.publicSummaryEnabled).toBe(false);
    expect(c.retentionMonths).toBe(12);
  });

  it('oblique photos (ADR 0004): off by default, on with our User-Agent', () => {
    expect(loadConfig({ NODE_ENV: 'test' }).oblique).toBeNull();
    expect(
      loadConfig({ NODE_ENV: 'test', OBLIQUE_PHOTOS: '1', OBLIQUE_USER_AGENT: 'roofit.solar (+x)' }).oblique,
    ).toEqual({
      userAgent: 'roofit.solar (+x)',
      baseUrl: 'https://fotoladu.maaruum.ee',
    });
    const text = readFileSync(new URL('../../../../.env.example', import.meta.url), 'utf8');
    expect(text).toMatch(/^OBLIQUE_PHOTOS=0$/m);
  });

  it('production estimate: PVGIS by default, the simple table on request (BE-6.2)', () => {
    expect(loadConfig({ NODE_ENV: 'test' }).productionEstimator).toBe('pvgis');
    expect(loadConfig({ NODE_ENV: 'test', PRODUCTION_ESTIMATOR: 'simple' }).productionEstimator).toBe(
      'simple',
    );
    expect(() => loadConfig({ NODE_ENV: 'test', PRODUCTION_ESTIMATOR: 'google' })).toThrow(
      /PRODUCTION_ESTIMATOR/,
    );
  });

  it('AI refiner (AI-1): off by default; manual/auto need the key and the agent ids', () => {
    expect(loadConfig({ NODE_ENV: 'test' }).ai).toBeNull();
    let error: ConfigError | undefined;
    try {
      loadConfig({ NODE_ENV: 'test', AI_REFINEMENT: 'manual', AI_AGENT_ID: 'agent_1' });
    } catch (e) {
      error = e as ConfigError;
    }
    expect(error!.issues).toEqual([
      'ANTHROPIC_API_KEY: is required when AI_REFINEMENT=manual (see .env.example)',
      'AI_ENVIRONMENT_ID: is required when AI_REFINEMENT=manual (see .env.example)',
    ]);
    const c = loadConfig({
      NODE_ENV: 'test',
      AI_REFINEMENT: 'auto',
      ANTHROPIC_API_KEY: 'sk-test',
      AI_AGENT_ID: 'agent_1',
      AI_ENVIRONMENT_ID: 'env_1',
      AI_TIMEOUT_SECONDS: '120',
    });
    expect(c.ai).toEqual({
      mode: 'auto',
      agentId: 'agent_1',
      environmentId: 'env_1',
      budgetCents: 300,
      timeoutMs: 120_000,
      publicDailyLimit: 20,
    });
    // the key itself is not kept in the config (it could end up in a log)
    expect(JSON.stringify(c)).not.toContain('sk-test');
  });

  it('treats empty values as not set', () => {
    expect(loadConfig({ NODE_ENV: 'test', PORT: '', GEOCODER: '' }).port).toBe(4000);
  });

  it('requires DATABASE_URL outside tests (BE-2.1)', () => {
    for (const env of ['development', 'production'] as const) {
      let error: ConfigError | undefined;
      try {
        loadConfig({ NODE_ENV: env });
      } catch (e) {
        error = e as ConfigError;
      }
      expect(error, env).toBeInstanceOf(ConfigError);
      expect(error!.issues).toEqual(['DATABASE_URL: is required (see .env.example)']);
    }
    // tests that do not touch the database may leave it unset
    expect(loadConfig({ NODE_ENV: 'test' }).databaseUrl).toBeNull();
  });

  it('only warns about contract violations in production', () => {
    expect(loadConfig({ NODE_ENV: 'production', DATABASE_URL: DB_URL }).contractValidation).toBe('warn');
    expect(loadConfig({ NODE_ENV: 'test' }).contractValidation).toBe('strict');
    expect(
      loadConfig({ NODE_ENV: 'production', DATABASE_URL: DB_URL, CONTRACT_VALIDATION: 'off' })
        .contractValidation,
    ).toBe('off');
  });

  it('rejects an invalid environment with every problem listed', () => {
    let error: ConfigError | undefined;
    try {
      loadConfig({ PORT: 'eighty', GEOCODER: 'google', DATABASE_URL: 'mysql://x', WORKER_INLINE: 'yes' });
    } catch (e) {
      error = e as ConfigError;
    }
    expect(error).toBeInstanceOf(ConfigError);
    expect(error!.issues.map((i) => i.split(':')[0]).sort()).toEqual(
      ['DATABASE_URL', 'GEOCODER', 'PORT', 'WORKER_INLINE'].sort(),
    );
    expect(error!.message).toMatch(/^Invalid configuration:/);
  });

  it('the server refuses to start with a clear message', () => {
    const server = fileURLToPath(new URL('../../src/server.ts', import.meta.url));
    const run = spawnSync(process.execPath, ['--import', 'tsx', server], {
      env: { PATH: process.env.PATH, PORT: 'not-a-port' },
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('Invalid configuration');
    expect(run.stderr).toContain('PORT');
  });
});

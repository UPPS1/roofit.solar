import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../../src/config';

describe('loadConfig (BE-1.1)', () => {
  const DB_URL = 'postgresql://roofit:roofit@localhost:5432/roofit';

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

  it('production estimate: PVGIS by default, the simple table on request (BE-6.2)', () => {
    expect(loadConfig({ NODE_ENV: 'test' }).productionEstimator).toBe('pvgis');
    expect(loadConfig({ NODE_ENV: 'test', PRODUCTION_ESTIMATOR: 'simple' }).productionEstimator).toBe(
      'simple',
    );
    expect(() => loadConfig({ NODE_ENV: 'test', PRODUCTION_ESTIMATOR: 'google' })).toThrow(
      /PRODUCTION_ESTIMATOR/,
    );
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

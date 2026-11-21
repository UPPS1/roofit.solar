import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../../src/config';

describe('loadConfig (BE-1.1)', () => {
  it('has working defaults for local development', () => {
    const c = loadConfig({});
    expect(c).toEqual(
      expect.objectContaining({
        env: 'development',
        port: 4000,
        host: '0.0.0.0',
        geocoder: 'fixture',
        databaseUrl: null,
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

  it('treats empty values as not set', () => {
    expect(loadConfig({ PORT: '', GEOCODER: '' }).port).toBe(4000);
  });

  it('only warns about contract violations in production', () => {
    expect(loadConfig({ NODE_ENV: 'production' }).contractValidation).toBe('warn');
    expect(loadConfig({ NODE_ENV: 'test' }).contractValidation).toBe('strict');
    expect(loadConfig({ NODE_ENV: 'production', CONTRACT_VALIDATION: 'off' }).contractValidation).toBe('off');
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

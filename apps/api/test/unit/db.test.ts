import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config';
import { DatabaseNotConfiguredError, createDb } from '../../src/db';

describe('createDb (BE-2.1)', () => {
  it('fails clearly when no DATABASE_URL is configured', () => {
    const config = loadConfig({ NODE_ENV: 'test' });
    expect(config.databaseUrl).toBeNull();
    expect(() => createDb(config)).toThrow(DatabaseNotConfiguredError);
  });

  it('builds a client for a configured database', async () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://roofit:roofit@localhost:5432/roofit',
    });
    const db = createDb(config);
    try {
      // the models from the schema are present on the client (no connection needed)
      expect(typeof db.roofRequest.findMany).toBe('function');
      expect(typeof db.panelLayout.findMany).toBe('function');
    } finally {
      await db.$disconnect();
    }
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestApp } from '../helpers/app';

let t: TestApp | undefined;
afterEach(async () => {
  await t?.app.close();
  t = undefined;
});

describe('request ids and logging (BE-1.1)', () => {
  it('every request gets an id, returned in X-Request-Id and written to the logs as requestId', async () => {
    t = await buildTestApp();
    const res = await t.app.inject({ method: 'GET', url: '/health' });
    const id = res.headers['x-request-id'];
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    const lines = t.logs.filter((l) => l.requestId === id);
    expect(lines.length).toBeGreaterThanOrEqual(2); // incoming request + request completed
  });

  it('reuses a well-formed incoming X-Request-Id, replaces a malformed one', async () => {
    t = await buildTestApp();
    const ok = await t.app.inject({
      method: 'GET',
      url: '/health',
      headers: { 'x-request-id': 'web-1234abcd' },
    });
    expect(ok.headers['x-request-id']).toBe('web-1234abcd');
    const bad = await t.app.inject({ method: 'GET', url: '/health', headers: { 'x-request-id': 'x\ny' } });
    expect(bad.headers['x-request-id']).not.toBe('x\ny');
  });

  it('redacts personal data (contact, email, password, phone) from log entries', async () => {
    t = await buildTestApp();
    t.app.log.info(
      {
        body: { contact: { name: 'Mari Maasikas', email: 'mari@example.com', phone: '+3725550000' } },
        login: { email: 'admin@example.com', password: 'hunter22' },
        email: 'x@example.com',
      },
      'payload',
    );
    const line = JSON.stringify(t.logs.find((l) => l.msg === 'payload'));
    for (const secret of [
      'Mari Maasikas',
      'mari@example.com',
      '+3725550000',
      'admin@example.com',
      'hunter22',
      'x@example.com',
    ]) {
      expect(line).not.toContain(secret);
    }
    expect(line).toContain('[redacted]');
  });
});

describe('LOD2 empty table (local In-ADS pairing)', () => {
  it('warns when BUILDINGS=lod2 and lod2_buildings is empty', async () => {
    t = await buildTestApp({ BUILDINGS: 'lod2' });
    expect(t.logs.some((l) => String(l.msg).includes('lod2_buildings is empty'))).toBe(true);
  });

  it('does not warn for fixture buildings', async () => {
    t = await buildTestApp({ BUILDINGS: 'fixture' });
    expect(t.logs.some((l) => String(l.msg).includes('lod2_buildings is empty'))).toBe(false);
  });
});

describe('Swagger UI (BE-1.3)', () => {
  it('/docs serves the UI and /docs/json the full contract with every endpoint', async () => {
    t = await buildTestApp();
    let ui = await t.app.inject({ method: 'GET', url: '/docs' });
    for (let hops = 0; ui.statusCode === 302 && hops < 3; hops++) {
      const location = String(ui.headers.location);
      ui = await t.app.inject({
        method: 'GET',
        url: location.startsWith('/') ? location : `/docs/${location.replace(/^\.\//, '')}`,
      });
    }
    expect(ui.statusCode).toBe(200);
    expect(ui.headers['content-type']).toContain('text/html');
    const spec = (await t.app.inject({ method: 'GET', url: '/docs/json' })).json() as {
      paths: Record<string, object>;
    };
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining([
        '/health',
        '/v1/addresses/search',
        '/v1/roof-requests',
        '/v1/admin/roof-requests/{requestId}/layout',
      ]),
    );
    expect(Object.keys(spec.paths)).toHaveLength(26); // + CC-5, CC-6, CC-7 photos, CC-8 building AI, CC-9 building photos, CC-11 oblique, CC-12 facade
  });

  it('is not served in production', async () => {
    t = await buildTestApp({ NODE_ENV: 'production' });
    expect((await t.app.inject({ method: 'GET', url: '/docs/json' })).statusCode).toBe(404);
  });
});

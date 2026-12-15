// BE-3.2 / BE-3.3: the public address and building endpoints against the contract.
import { afterEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestApp } from '../helpers/app';
import { expectMatchesContract } from '../helpers/contract';
import { addressRoutes } from '../../src/modules/addresses/routes';

/** An app without the feature routes, so a test can register its own geocoder. */
const BARE = { featureRoutes: false };

let t: TestApp | undefined;
afterEach(async () => {
  await t?.app.close();
  t = undefined;
});

describe('GET /v1/addresses/search (BE-3.2)', () => {
  it('200 with an empty list for an unknown address', async () => {
    t = await buildTestApp();
    const res = await t.app.inject({ method: 'GET', url: '/v1/addresses/search?q=puudub-selline' });
    expectMatchesContract(res, 'searchAddresses', 200);
    expect(res.json()).toEqual({ items: [] });
  });

  it('400 when q is missing or too short', async () => {
    t = await buildTestApp();
    for (const url of ['/v1/addresses/search', '/v1/addresses/search?q=ab']) {
      const res = await t.app.inject({ method: 'GET', url });
      expectMatchesContract(res, 'searchAddresses', 400);
    }
  });

  it('serves a repeated search from the cache (the source is called once)', async () => {
    let calls = 0;
    t = await buildTestApp(
      {},
      async (app) => {
        await app.register(addressRoutes, {
          geocoder: {
            name: 'counting',
            search: () => {
              calls += 1;
              return Promise.resolve([{ id: 'a', label: 'Aadress 1', lat: 58.3, lng: 26.7 }]);
            },
          },
        });
      },
      BARE,
    );

    await t.app.inject({ method: 'GET', url: '/v1/addresses/search?q=aadress' });
    await t.app.inject({ method: 'GET', url: '/v1/addresses/search?q=Aadress ' });
    expect(calls).toBe(1);
  });

  it('502 when the geocoder fails', async () => {
    t = await buildTestApp(
      {},
      async (app) => {
        await app.register(addressRoutes, {
          geocoder: { name: 'broken', search: () => Promise.reject(new Error('boom')) },
        });
      },
      BARE,
    );

    const res = await t.app.inject({ method: 'GET', url: '/v1/addresses/search?q=aadress' });
    expectMatchesContract(res, 'searchAddresses', 502);
  });

  it('429 with Retry-After once the per-IP limit is used up', async () => {
    t = await buildTestApp();
    let last = await t.app.inject({ method: 'GET', url: '/v1/addresses/search?q=aadress' });
    // the limit is 30/min/IP; vary q so the cache cannot answer
    for (let i = 0; i < 35 && last.statusCode !== 429; i += 1) {
      last = await t.app.inject({ method: 'GET', url: `/v1/addresses/search?q=aadress${i}` });
    }
    expectMatchesContract(last, 'searchAddresses', 429);
    expect(Number(last.headers['retry-after'])).toBeGreaterThan(0);
  });
});

describe('GET /v1/buildings (BE-3.3)', () => {
  it('200 with an empty list far from any building', async () => {
    t = await buildTestApp();
    const res = await t.app.inject({ method: 'GET', url: '/v1/buildings?lat=57.5&lng=20.5' });
    expectMatchesContract(res, 'findBuildings', 200);
    expect(res.json()).toEqual({ items: [] });
  });

  it('400 for a missing or out-of-range coordinate', async () => {
    t = await buildTestApp();
    for (const bad of [
      '/v1/buildings?lat=58.35',
      '/v1/buildings?lat=120&lng=26.7',
      '/v1/buildings?lat=x&lng=26.7',
    ]) {
      const res = await t.app.inject({ method: 'GET', url: bad });
      expectMatchesContract(res, 'findBuildings', 400);
    }
  });
});

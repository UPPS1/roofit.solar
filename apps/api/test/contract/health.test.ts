import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONTRACT_VERSION } from '@roofit/contracts';
import { buildTestApp, type TestApp } from '../helpers/app';
import { expectMatchesContract } from '../helpers/contract';

describe('GET /health (getHealth)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.app.close());

  it('200 matches the contract', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/health' });
    expectMatchesContract(res, 'getHealth', 200);
    expect(res.json()).toEqual({ status: 'ok', version: CONTRACT_VERSION });
  });
});

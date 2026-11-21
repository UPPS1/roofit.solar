// BE-7.1: login, logout, me and the staff check on secured operations, against the real database.
import { hash as argon2Hash } from '@node-rs/argon2';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { DbConnection } from '../../src/db';
import { createAuthRepo, hashToken } from '../../src/modules/auth/repo';
import { createAuthService, SESSION_COOKIE } from '../../src/modules/auth/service';
import { buildTestApp, type TestApp } from '../helpers/app';
import { expectMatchesContract } from '../helpers/contract';
import { createTestDb } from '../helpers/db';

const EMAIL = 'mari.tamm@auth.test';
const PASSWORD = 'correct horse battery';

let db: DbConnection;
let userId: string;
beforeAll(async () => {
  db = createTestDb();
  await db.user.deleteMany({ where: { email: { endsWith: '@auth.test' } } });
  const user = await db.user.create({
    data: { email: EMAIL, name: 'Mari Tamm', role: 'admin', passwordHash: await argon2Hash(PASSWORD) },
  });
  userId = user.id;
});
afterAll(async () => {
  await db.user.deleteMany({ where: { email: { endsWith: '@auth.test' } } }); // sessions cascade
  await db.$disconnect();
});

let t: TestApp | undefined;
afterEach(async () => {
  await t?.app.close();
  t = undefined;
});

/** A test-only handler for an admin operation, as BE-7.2 will register it. */
const withAdminRoute = async (app: FastifyInstance) => {
  app.operation('listRoofRequests', async (req) => ({ reached: true, staff: req.staff }));
};

const login = (app: FastifyInstance, body: object, remoteAddress = '127.0.0.1') =>
  app.inject({ method: 'POST', url: '/v1/auth/login', payload: body, remoteAddress });

/** `name=value` of the Set-Cookie header, for the next request. */
function sessionCookie(res: { headers: Record<string, unknown> }): string {
  const raw = [res.headers['set-cookie']].flat().find((c) => String(c).startsWith(`${SESSION_COOKIE}=`));
  if (!raw) throw new Error('no session cookie');
  return String(raw).split(';')[0]!;
}

describe('POST /v1/auth/login (login)', () => {
  it('200 StaffUser and an httpOnly, SameSite=Lax session cookie for 7 days', async () => {
    t = await buildTestApp();
    const res = await login(t.app, { email: EMAIL, password: PASSWORD });
    expectMatchesContract(res, 'login', 200);
    expect(res.json()).toEqual({ id: userId, email: EMAIL, name: 'Mari Tamm', role: 'admin' });
    const cookie = String([res.headers['set-cookie']].flat()[0]);
    expect(cookie).toMatch(new RegExp(`^${SESSION_COOKIE}=[A-Za-z0-9_-]{43};`));
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('Max-Age=604800');
    expect(cookie).not.toContain('Secure'); // plain http in development and tests
  });

  it('the database stores only the SHA-256 of the token, valid for 7 days', async () => {
    t = await buildTestApp();
    const token = sessionCookie(await login(t.app, { email: EMAIL, password: PASSWORD })).split('=')[1]!;
    const session = await db.session.findUnique({ where: { tokenHash: hashToken(token) } });
    expect(session?.userId).toBe(userId);
    expect(await db.session.count({ where: { tokenHash: token } })).toBe(0);
    const days = (session!.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThanOrEqual(7);
  });

  it('the e-mail address is case-insensitive', async () => {
    t = await buildTestApp();
    const res = await login(t.app, { email: 'Mari.Tamm@AUTH.test', password: PASSWORD });
    expectMatchesContract(res, 'login', 200);
  });

  it('the cookie is Secure in production', async () => {
    t = await buildTestApp({ NODE_ENV: 'production' });
    const res = await login(t.app, { email: EMAIL, password: PASSWORD });
    expect(String([res.headers['set-cookie']].flat()[0])).toContain('Secure');
  });

  it('401 with the same answer for a wrong password and an unknown e-mail, and no cookie', async () => {
    t = await buildTestApp();
    const wrong = await login(t.app, { email: EMAIL, password: 'wrong password' });
    const unknown = await login(t.app, { email: 'nobody@auth.test', password: PASSWORD });
    for (const res of [wrong, unknown]) {
      expectMatchesContract(res, 'login', 401);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    expect(unknown.json()).toEqual(wrong.json());
  });

  it('429 with Retry-After after 5 attempts a minute from one IP', async () => {
    t = await buildTestApp();
    for (let i = 0; i < 5; i++) {
      expect((await login(t.app, { email: `x${i}@auth.test`, password: 'wrong password' })).statusCode).toBe(
        401,
      );
    }
    // even the right password is refused until the window has passed
    const res = await login(t.app, { email: EMAIL, password: PASSWORD });
    expectMatchesContract(res, 'login', 429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(60);
    // another IP is not affected
    expect((await login(t.app, { email: EMAIL, password: PASSWORD }, '10.0.0.2')).statusCode).toBe(200);
  });

  it('429 after 5 attempts a minute for one e-mail address, whatever the IP', async () => {
    t = await buildTestApp();
    for (let i = 0; i < 5; i++) {
      const res = await login(t.app, { email: EMAIL, password: 'wrong password' }, `10.0.1.${i}`);
      expect(res.statusCode).toBe(401);
    }
    const res = await login(t.app, { email: EMAIL.toUpperCase(), password: PASSWORD }, '10.0.1.99');
    expectMatchesContract(res, 'login', 429);
  });
});

describe('GET /v1/auth/me (getMe)', () => {
  it('200 StaffUser with the session cookie', async () => {
    t = await buildTestApp();
    const cookie = sessionCookie(await login(t.app, { email: EMAIL, password: PASSWORD }));
    const res = await t.app.inject({ method: 'GET', url: '/v1/auth/me', headers: { cookie } });
    expectMatchesContract(res, 'getMe', 200);
    expect(res.json()).toEqual({ id: userId, email: EMAIL, name: 'Mari Tamm', role: 'admin' });
  });

  it.each([
    ['no cookie', undefined],
    ['an unknown token', `${SESSION_COOKIE}=not-a-session`],
    ['an empty cookie', `${SESSION_COOKIE}=`],
  ])('401 with %s', async (_why, cookie) => {
    t = await buildTestApp();
    const res = await t.app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: cookie ? { cookie } : {},
    });
    expectMatchesContract(res, 'getMe', 401);
  });

  it('401 with an expired session', async () => {
    t = await buildTestApp();
    await createAuthRepo(db).createSession(userId, 'expired-token', new Date(Date.now() - 1000));
    const res = await t.app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { cookie: `${SESSION_COOKIE}=expired-token` },
    });
    expectMatchesContract(res, 'getMe', 401);
  });
});

describe('POST /v1/auth/logout (logout)', () => {
  it('204, clears the cookie and ends the session', async () => {
    t = await buildTestApp();
    const cookie = sessionCookie(await login(t.app, { email: EMAIL, password: PASSWORD }));
    const res = await t.app.inject({ method: 'POST', url: '/v1/auth/logout', headers: { cookie } });
    expectMatchesContract(res, 'logout', 204);
    const cleared = String([res.headers['set-cookie']].flat()[0]);
    expect(cleared).toMatch(new RegExp(`^${SESSION_COOKIE}=;`));
    expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970/);
    const me = await t.app.inject({ method: 'GET', url: '/v1/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(401);
    expect(await db.session.count({ where: { tokenHash: hashToken(cookie.split('=')[1]!) } })).toBe(0);
  });

  it('204 without a session too (idempotent; the contract documents no 401)', async () => {
    t = await buildTestApp();
    for (const headers of [{}, { cookie: `${SESSION_COOKIE}=unknown` }]) {
      expectMatchesContract(
        await t.app.inject({ method: 'POST', url: '/v1/auth/logout', headers }),
        'logout',
        204,
      );
    }
  });
});

describe('secured operations (requireStaff)', () => {
  it('an admin endpoint without a cookie → 401, before the request is validated', async () => {
    t = await buildTestApp({}, withAdminRoute);
    const res = await t.app.inject({ method: 'GET', url: '/v1/admin/roof-requests?pageSize=bogus' });
    expectMatchesContract(res, 'listRoofRequests', 401);
  });

  it('an admin endpoint with a valid session reaches the handler with req.staff', async () => {
    t = await buildTestApp({ CONTRACT_VALIDATION: 'off' }, withAdminRoute);
    const cookie = sessionCookie(await login(t.app, { email: EMAIL, password: PASSWORD }));
    const res = await t.app.inject({ method: 'GET', url: '/v1/admin/roof-requests', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      reached: true,
      staff: { id: userId, email: EMAIL, name: 'Mari Tamm', role: 'admin' },
    });
  });

  it('every secured operation of the contract except logout requires a session', async () => {
    const { operations } = await import('../../src/plugins/contract');
    const secured = [...operations.values()].filter((op) => op.requiresStaff).map((op) => op.operationId);
    expect(secured.sort()).toEqual(
      [
        'correctMeasurement',
        'getMe',
        'getRoofRequest',
        'listRoofRequests',
        'listMeasurements',
        'recomputeLayout',
        'remeasureRoofRequest',
        'updateRoofRequest',
      ].sort(),
    );
    expect(operations.get('logout')!.requiresStaff).toBe(false);
  });

  it('registering a secured operation without the auth plugin fails at startup', async () => {
    await expect(
      buildTestApp({ DATABASE_URL: '' }, withAdminRoute, { featureRoutes: false }),
    ).rejects.toThrow(/listRoofRequests is secured \(cookieAuth\): register authPlugin first/);
  });
});

describe('auth service', () => {
  it('a malformed stored hash is a failed login, not a server error', async () => {
    const bad = await db.user.create({
      data: { email: 'broken@auth.test', name: 'Katki', role: 'sales', passwordHash: 'not-a-hash' },
    });
    expect(await createAuthService(db).login('broken@auth.test', PASSWORD)).toBeNull();
    await db.user.delete({ where: { id: bad.id } });
  });
});

// Staff sessions for tests of secured operations (BE-7.1).
import { hash as argon2Hash } from '@node-rs/argon2';
import type { FastifyInstance } from 'fastify';
import type { DbConnection } from '../../src/db';
import { SESSION_COOKIE } from '../../src/modules/auth/service';

export const TEST_STAFF_PASSWORD = 'correct horse battery';

/** Creates (or replaces) a staff user; remove it with `db.user.delete` (its sessions cascade). */
export async function createTestStaff(db: DbConnection, email: string, role: 'admin' | 'sales' = 'admin') {
  await db.user.deleteMany({ where: { email } });
  return db.user.create({
    data: { email, name: 'Test Töötaja', role, passwordHash: await argon2Hash(TEST_STAFF_PASSWORD) },
  });
}

/** `name=value` of the session cookie in a response's Set-Cookie header. */
export function sessionCookie(res: { headers: Record<string, unknown> }): string {
  const raw = [res.headers['set-cookie']].flat().find((c) => String(c).startsWith(`${SESSION_COOKIE}=`));
  if (!raw) throw new Error('no session cookie');
  return String(raw).split(';')[0]!;
}

/** Logs in through the API and returns the `cookie` header for the next requests. */
export async function loginCookie(app: FastifyInstance, email: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email, password: TEST_STAFF_PASSWORD },
  });
  if (res.statusCode !== 200) throw new Error(`login failed: ${res.statusCode} ${res.body}`);
  return sessionCookie(res);
}

// Staff login (BE-7.1): argon2id, database sessions, constant-time failure.
import { randomBytes } from 'node:crypto';
import { hash as argon2Hash, verify as argon2Verify } from '@node-rs/argon2';
import type { StaffUser } from '@roofit/contracts';
import type { Db } from '../../db';
import { toStaffUser } from './mapper';
import { createAuthRepo } from './repo';

/** Session lifetime and cookie Max-Age (BE-7.1: 7 days). */
export const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;
export const SESSION_COOKIE = 'rf_session';

export type LoginResult = { user: StaffUser; token: string; expiresAt: Date } | null;

export function createAuthService(db: Db, opts: { now?: () => Date } = {}) {
  const repo = createAuthRepo(db);
  const now = opts.now ?? (() => new Date());
  // a real argon2id hash of a random secret: an unknown e-mail costs one verify like a known one
  let dummyHash: Promise<string> | null = null;
  const dummy = () => (dummyHash ??= argon2Hash(randomBytes(32).toString('hex')));

  return {
    /** null for a wrong e-mail or password: the caller must not say which. */
    async login(email: string, password: string): Promise<LoginResult> {
      const user = await repo.findUserByEmail(email.trim());
      const hash = user?.passwordHash ?? (await dummy());
      let ok = false;
      try {
        ok = await argon2Verify(hash, password);
      } catch {
        ok = false; // a malformed stored hash is a failed login, not a server error
      }
      if (!user || !ok) return null;
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(now().getTime() + SESSION_TTL_MS);
      await repo.createSession(user.id, token, expiresAt);
      return { user: toStaffUser(user), token, expiresAt };
    },

    /** The logged-in staff user for a session token, or null. */
    async authenticate(token: string | undefined): Promise<StaffUser | null> {
      if (!token) return null;
      const session = await repo.findValidSession(token, now());
      return session ? toStaffUser(session.user) : null;
    },

    async logout(token: string | undefined): Promise<void> {
      if (token) await repo.deleteSession(token);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;

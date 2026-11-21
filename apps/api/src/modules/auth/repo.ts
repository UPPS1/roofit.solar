// Database access for staff users and login sessions (BE-2.3, used by BE-7.1).
import { createHash } from 'node:crypto';
import type { Db } from '../../db';
import type { Session, User } from '../../generated/prisma/client';

/** Only the hash of the session cookie token is stored. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export function createAuthRepo(db: Db) {
  return {
    /** E-mails are stored lower-cased, so the lookup is case-insensitive. */
    async findUserByEmail(email: string): Promise<User | null> {
      return db.user.findUnique({ where: { email: email.toLowerCase() } });
    },

    async findUserById(id: string): Promise<User | null> {
      return db.user.findUnique({ where: { id } });
    },

    async createSession(userId: string, token: string, expiresAt: Date): Promise<Session> {
      return db.session.create({ data: { userId, tokenHash: hashToken(token), expiresAt } });
    },

    /** The session and its user, or null when the token is unknown or has expired. */
    async findValidSession(token: string, now = new Date()): Promise<(Session & { user: User }) | null> {
      return db.session.findFirst({
        where: { tokenHash: hashToken(token), expiresAt: { gt: now } },
        include: { user: true },
      });
    },

    /** Logout. Deleting an already deleted session is not an error. */
    async deleteSession(token: string): Promise<void> {
      await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
    },

    /** Housekeeping (BE-8.3). */
    async deleteExpiredSessions(now = new Date()): Promise<number> {
      const { count } = await db.session.deleteMany({ where: { expiresAt: { lte: now } } });
      return count;
    },
  };
}

export type AuthRepo = ReturnType<typeof createAuthRepo>;

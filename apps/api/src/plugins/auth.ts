// Staff authentication (BE-7.1): `rf_session` cookie → `req.staff`. `app.requireStaff` is attached
// by the contract plugin to every operation that the contract secures with cookieAuth and a 401.
import cookie from '@fastify/cookie';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import type { StaffUser } from '@roofit/contracts';
import { UnauthorizedError } from '../errors';
import { SESSION_COOKIE, createAuthService, type AuthService } from '../modules/auth/service';

declare module 'fastify' {
  interface FastifyInstance {
    auth: AuthService;
    /** onRequest hook: 401 unless the request carries a valid staff session. */
    requireStaff(req: FastifyRequest, reply: FastifyReply): Promise<void>;
  }
  interface FastifyRequest {
    /** Set by `requireStaff`. */
    staff: StaffUser | null;
  }
}

export const authPlugin = fp(async (app: FastifyInstance) => {
  if (!app.hasDecorator('db')) throw new Error('authPlugin needs the database (DATABASE_URL)');
  await app.register(cookie);
  app.decorate('auth', createAuthService(app.db));
  app.decorateRequest('staff', null);
  app.decorate('requireStaff', async function (req: FastifyRequest) {
    const staff = await app.auth.authenticate(req.cookies[SESSION_COOKIE]);
    if (staff === null) throw new UnauthorizedError('Logi sisse');
    req.staff = staff;
  });
});

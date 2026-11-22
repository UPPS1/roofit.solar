// POST /v1/auth/login, POST /v1/auth/logout, GET /v1/auth/me (BE-7.1).
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { LoginRequest } from '@roofit/contracts';
import { TooManyRequestsError, UnauthorizedError } from '../../errors';
import { createRateLimiter } from '../../lib/rate-limit';
import { SESSION_COOKIE, SESSION_TTL_MS } from './service';

/** BE-7.1: 5 attempts per minute per IP and per e-mail address. */
const LOGIN_LIMIT = { limit: 5, windowMs: 60_000 };

export async function authRoutes(app: FastifyInstance) {
  const byIp = createRateLimiter(LOGIN_LIMIT);
  const byEmail = createRateLimiter(LOGIN_LIMIT);
  const secure = app.config.env === 'production';

  const setCookie = (reply: FastifyReply, token: string, maxAgeS: number) =>
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      maxAge: maxAgeS,
    });

  app.operation('login', async (req, reply) => {
    const { email, password } = req.body as LoginRequest;
    for (const limit of [byIp.check(req.ip), byEmail.check(email.trim().toLowerCase())]) {
      if (!limit.allowed)
        throw new TooManyRequestsError(limit.retryAfterSeconds, 'Liiga palju sisselogimiskatseid');
    }
    const result = await app.auth.login(email, password);
    if (result === null) throw new UnauthorizedError('Vale e-post või parool');
    setCookie(reply, result.token, Math.floor(SESSION_TTL_MS / 1000));
    return result.user;
  });

  // idempotent: no session, an expired one or an unknown one all end logged out (contract: 204 only)
  app.operation('logout', async (req, reply) => {
    await app.auth.logout(req.cookies[SESSION_COOKIE]);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.status(204).send();
  });

  app.operation('getMe', async (req) => req.staff);
}

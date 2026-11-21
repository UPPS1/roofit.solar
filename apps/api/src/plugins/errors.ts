// Global error and not-found handlers: every error leaves as application/problem+json. BE-1.2.
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { AppError, NotFoundError } from '../errors';

export const PROBLEM_JSON = 'application/problem+json; charset=utf-8';

const pathOnly = (req: FastifyRequest) => req.url.split('?')[0];

function sendProblem(reply: FastifyReply, req: FastifyRequest, err: AppError) {
  for (const [k, v] of Object.entries(err.headers)) reply.header(k, v);
  return reply
    .status(err.status)
    .type(PROBLEM_JSON)
    .send(err.toProblem(pathOnly(req)));
}

export const errorHandlerPlugin = fp(async (app: FastifyInstance) => {
  app.setErrorHandler((error: FastifyError | Error, req, reply) => {
    if (error instanceof AppError) {
      if (error.status >= 500) req.log.error({ err: error }, error.message);
      return sendProblem(reply, req, error);
    }
    // Fastify's own errors (malformed JSON 400, unsupported media type 415, body too large 413, …)
    const status = 'statusCode' in error && typeof error.statusCode === 'number' ? error.statusCode : 500;
    if (status < 500) {
      const code = 'code' in error && typeof error.code === 'string' ? error.code : 'BAD_REQUEST';
      return sendProblem(reply, req, new AppError(status, titleFor(status), code, error.message));
    }
    // unexpected: log everything, reveal nothing
    req.log.error({ err: error }, 'unhandled error');
    return sendProblem(reply, req, new AppError(500, 'Internal Server Error', 'INTERNAL_ERROR'));
  });

  app.setNotFoundHandler((req, reply) =>
    sendProblem(
      reply,
      req,
      new NotFoundError(`Route ${req.method} ${pathOnly(req)} not found`, 'ROUTE_NOT_FOUND'),
    ),
  );
});

function titleFor(status: number): string {
  const titles: Record<number, string> = {
    400: 'Bad Request',
    401: 'Unauthorized',
    404: 'Not Found',
    405: 'Method Not Allowed',
    409: 'Conflict',
    413: 'Content Too Large',
    415: 'Unsupported Media Type',
    422: 'Unprocessable Content',
    429: 'Too Many Requests',
  };
  return titles[status] ?? 'Error';
}

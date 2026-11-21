// Application errors → application/problem+json (contract schemas Problem, ValidationProblem). BE-1.2.
import type { Problem, ValidationProblem } from '@roofit/contracts';

export type FieldError = ValidationProblem['errors'][number];

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly title: string,
    readonly code: string,
    detail?: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(detail ?? title);
    this.name = new.target.name;
  }

  /** Problem body; `instance` is the request path without the query (it may carry tokens). */
  toProblem(instance?: string): Problem {
    return {
      type: 'about:blank',
      title: this.title,
      status: this.status,
      code: this.code,
      ...(this.message !== this.title ? { detail: this.message } : {}),
      ...(instance ? { instance } : {}),
    };
  }
}

export class BadRequestError extends AppError {
  constructor(detail?: string, code = 'BAD_REQUEST') {
    super(400, 'Bad Request', code, detail);
  }
}

export class UnauthorizedError extends AppError {
  constructor(detail?: string) {
    super(401, 'Unauthorized', 'UNAUTHORIZED', detail);
  }
}

export class NotFoundError extends AppError {
  constructor(detail?: string, code = 'NOT_FOUND') {
    super(404, 'Not Found', code, detail);
  }
}

export class ConflictError extends AppError {
  constructor(detail?: string, code = 'CONFLICT') {
    super(409, 'Conflict', code, detail);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(retryAfterSeconds: number, detail?: string) {
    super(429, 'Too Many Requests', 'RATE_LIMITED', detail, {
      'retry-after': String(Math.ceil(retryAfterSeconds)),
    });
  }
}

/** An external service (geocoder, data source) failed or timed out. */
export class UpstreamError extends AppError {
  constructor(detail?: string, code: 'UPSTREAM_ERROR' | 'UPSTREAM_TIMEOUT' = 'UPSTREAM_ERROR') {
    super(502, 'Bad Gateway', code, detail);
  }
}

/** Field-level validation failure: 422 `ValidationProblem`, or 400 where the operation documents only that. */
export class ValidationError extends AppError {
  constructor(
    readonly errors: FieldError[],
    status: 400 | 422 = 422,
  ) {
    super(
      status,
      status === 422 ? 'Unprocessable Content' : 'Bad Request',
      'VALIDATION_FAILED',
      'Request validation failed',
    );
  }

  override toProblem(instance?: string): ValidationProblem {
    return { ...super.toProblem(instance), errors: this.errors };
  }
}

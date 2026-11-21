// Shared API client (FE-0.2). Components never call fetch directly: features/<x>/api/*.ts hooks use
// `api` + `unwrap` inside TanStack Query. In the browser the base URL is /api (Next rewrites it to the
// backend; in mock mode MSW answers before the request leaves the browser).
import { createApiClient, type Problem, type ValidationProblem } from '@roofit/contracts';

export class ApiError extends Error {
  readonly status: number;
  readonly problem: Problem | null;
  /** Field errors from a 422 ValidationProblem, keyed by JSON path (e.g. "contact.email"). */
  readonly fieldErrors: Record<string, string>;
  /** Seconds from the Retry-After header (429), if present. */
  readonly retryAfterS: number | null;

  constructor(
    status: number,
    problem: Problem | ValidationProblem | null,
    retryAfterS: number | null = null,
  ) {
    super(problem?.title ?? (status === 0 ? 'Network error' : `HTTP ${status}`));
    this.name = 'ApiError';
    this.status = status;
    this.problem = problem;
    this.retryAfterS = retryAfterS;
    this.fieldErrors = {};
    if (problem && 'errors' in problem && Array.isArray(problem.errors)) {
      for (const e of problem.errors) this.fieldErrors[e.field] = e.message;
    }
  }

  /** Machine-readable code from the Problem body, e.g. RATE_LIMITED, UPSTREAM_TIMEOUT. */
  get code(): string | undefined {
    return this.problem?.code;
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

const isProblem = (x: unknown): x is Problem =>
  typeof x === 'object' && x !== null && 'status' in x && 'title' in x;

/** Typed client for a base URL. Tests pass an absolute URL; the app uses `api`. */
export function createClient(baseUrl: string) {
  // Resolve fetch at call time, not at module load, so test/mocking setups that patch fetch later still apply.
  return createApiClient(baseUrl, { fetch: (request: Request) => globalThis.fetch(request) });
}

export const api = createClient('/api');

/** Turns an openapi-fetch result into data or a thrown ApiError. */
export async function unwrap<T>(
  request: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  let result: { data?: T; error?: unknown; response: Response };
  try {
    result = await request;
  } catch {
    throw new ApiError(0, null);
  }
  const { data, error, response } = result;
  if (!response.ok || error !== undefined) {
    const retryAfter = response.headers.get('Retry-After');
    throw new ApiError(
      response.status,
      isProblem(error) ? error : null,
      retryAfter ? Number(retryAfter) : null,
    );
  }
  return data as T;
}

// Fixed-window rate limiting per key (BE-3.2, BE-4.5). In-memory: one API process.
export type RateLimiter = {
  /** Counts one hit. `retryAfterSeconds` is set when the limit is already used up. */
  check(key: string): { allowed: boolean; retryAfterSeconds: number };
};

export function createRateLimiter(opts: {
  limit: number;
  windowMs: number;
  now?: () => number;
}): RateLimiter {
  const { limit, windowMs } = opts;
  const now = opts.now ?? Date.now;
  const windows = new Map<string, { count: number; resetAt: number }>();

  return {
    check(key) {
      const t = now();
      const current = windows.get(key);
      if (current === undefined || current.resetAt <= t) {
        windows.set(key, { count: 1, resetAt: t + windowMs });
        // drop windows that have expired, so the map cannot grow without bound
        if (windows.size > 10_000) {
          for (const [k, w] of windows) if (w.resetAt <= t) windows.delete(k);
        }
        return { allowed: true, retryAfterSeconds: 0 };
      }
      if (current.count >= limit) {
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - t) / 1000)) };
      }
      current.count += 1;
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}

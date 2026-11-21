'use client';

// Customer status page polling (FE-4.1): GET /v1/roof-requests/{id}?token= every 3 s until the status is
// final or 2 minutes have passed since the page opened. After that the page says the result comes by e-mail.
import type { MeasurementStatus } from '@roofit/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, ApiError, unwrap } from '@/lib/api';
import { shouldRetry } from '@/lib/query';

export const STATUS_POLL_MS = 3_000;
export const STATUS_MAX_POLL_MS = 120_000;

const FINAL: ReadonlySet<MeasurementStatus> = new Set(['measured', 'needs_manual_review', 'failed']);
export const isFinalStatus = (s: MeasurementStatus | undefined) => !!s && FINAL.has(s);

const isNotFound = (e: unknown) => e instanceof ApiError && e.status === 404;

export interface RequestStatusOptions {
  intervalMs?: number;
  maxMs?: number;
}

export function useRequestStatus(
  requestId: string,
  token: string | null,
  { intervalMs = STATUS_POLL_MS, maxMs = STATUS_MAX_POLL_MS }: RequestStatusOptions = {},
) {
  // When the page opened; the 2-minute window counts from here.
  const [openedAt] = useState(() => Date.now());
  const [timedOut, setTimedOut] = useState(false);

  const query = useQuery({
    queryKey: ['roof-request-status', requestId, token],
    queryFn: ({ signal }) =>
      unwrap(
        api.GET('/v1/roof-requests/{requestId}', {
          params: { path: { requestId }, query: { token: token! } },
          signal,
        }),
      ),
    enabled: !!token,
    staleTime: 0,
    // 404 is an answer (wrong link), not a failure to retry.
    retry: (n, e) => !isNotFound(e) && shouldRetry(n, e),
    refetchInterval: (q) => {
      if (isFinalStatus(q.state.data?.measurementStatus)) return false;
      if (isNotFound(q.state.error)) return false;
      if (Date.now() - openedAt >= maxMs) return false;
      return intervalMs;
    },
  });

  const final = isFinalStatus(query.data?.measurementStatus);
  useEffect(() => {
    if (final || timedOut) return;
    const id = setTimeout(() => setTimedOut(true), Math.max(0, openedAt + maxMs - Date.now()));
    return () => clearTimeout(id);
  }, [final, timedOut, openedAt, maxMs]);

  return {
    ...query,
    /** Still not final after the polling window: stop and promise an e-mail. */
    timedOut: timedOut && !final,
    notFound: !token || isNotFound(query.error),
  };
}

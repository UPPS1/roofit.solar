'use client';

import { useQuery } from '@tanstack/react-query';
import type { FacadeAppearance } from '@/features/customer/facade';
import { api, ApiError, unwrap } from '@/lib/api';
import { shouldRetry } from '@/lib/query';

export const DETAIL_POLL_MS = 5_000;

/** GET /v1/admin/roof-requests/{id} (FE-6.1). Polls every 5 s while the measurement is running. */
export function useRoofRequest(requestId: string) {
  return useQuery({
    queryKey: ['admin', 'roof-request', requestId],
    queryFn: ({ signal }) =>
      unwrap(api.GET('/v1/admin/roof-requests/{requestId}', { params: { path: { requestId } }, signal })),
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && shouldRetry(n, e),
    refetchInterval: (q) => {
      const s = q.state.data?.measurementStatus;
      return s === 'queued' || s === 'measuring' ? DETAIL_POLL_MS : false;
    },
  });
}

/** Saved photo reading for this request. 404 means there is nothing to draw yet. */
export function useRequestFacade(requestId: string | null) {
  return useQuery({
    queryKey: ['admin', 'facade', requestId],
    enabled: Boolean(requestId),
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/v1/admin/roof-requests/${requestId}/facade`, { signal });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`facade ${res.status}`);
      return (await res.json()) as FacadeAppearance;
    },
  });
}

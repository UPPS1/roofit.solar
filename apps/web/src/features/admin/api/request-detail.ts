'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FacadeAppearance } from '@roofit/contracts';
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

/**
 * POST /v1/admin/roof-requests/{id}/remeasure: measure again with the current roof data and rules.
 * The request goes back to `queued`; the detail polls until the new measurement is in.
 */
export function useRemeasure(requestId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.POST('/v1/admin/roof-requests/{requestId}/remeasure', { params: { path: { requestId } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'roof-request', requestId] }),
  });
}

/** GET /v1/admin/roof-requests/{id}/facade (CC-12): the saved reading; null before the first one (404). */
export function useRequestFacade(requestId: string | null) {
  return useQuery({
    queryKey: ['admin', 'facade', requestId],
    enabled: Boolean(requestId),
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && shouldRetry(n, e),
    queryFn: async ({ signal }): Promise<FacadeAppearance | null> => {
      try {
        return await unwrap(
          api.GET('/v1/admin/roof-requests/{requestId}/facade', {
            params: { path: { requestId: requestId! } },
            signal,
          }),
        );
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
  });
}

/**
 * POST …/facade (CC-12, A3): read the facade from the customer's photos and the oblique house crops.
 * The new reading replaces the saved one, so the 3D view and the tab show it at once.
 */
export function useReadFacade(requestId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.POST('/v1/admin/roof-requests/{requestId}/facade', { params: { path: { requestId } } })),
    onSuccess: (reading) => qc.setQueryData(['admin', 'facade', requestId], reading),
  });
}

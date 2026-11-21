'use client';

import type { RoofRefinement } from '@roofit/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';

export const REFINEMENT_POLL_MS = 3_000;
const active = (r: RoofRefinement | undefined) => r?.status === 'queued' || r?.status === 'running';

/** GET /v1/admin/roof-requests/{id}/refinements (AI-1, CC-6), newest first. Polls while one runs. */
export function useRefinements(requestId: string) {
  return useQuery({
    queryKey: ['admin', 'refinements', requestId],
    queryFn: async ({ signal }) =>
      (
        await unwrap(
          api.GET('/v1/admin/roof-requests/{requestId}/refinements', {
            params: { path: { requestId } },
            signal,
          }),
        )
      ).items,
    refetchInterval: (q) => (active(q.state.data?.[0]) ? REFINEMENT_POLL_MS : false),
  });
}

/** POST /v1/admin/roof-requests/{id}/refinements: queues a new AI review; it appears on top of the list. */
export function useStartRefinement(requestId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/v1/admin/roof-requests/{requestId}/refinements', { params: { path: { requestId } } }),
      ),
    onSuccess: (r: RoofRefinement) => {
      qc.setQueryData<RoofRefinement[]>(['admin', 'refinements', requestId], (old) => [r, ...(old ?? [])]);
      void qc.invalidateQueries({ queryKey: ['admin', 'refinements', requestId] });
    },
  });
}

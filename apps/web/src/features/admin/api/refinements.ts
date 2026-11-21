'use client';

import type { RoofRefinement } from '@roofit/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';

export const REFINEMENT_POLL_MS = 3_000;
const active = (r: RoofRefinement | undefined) => r?.status === 'queued' || r?.status === 'running';

/** Whose AI reviews: a stored request (admin, CC-6) or a building on the building step (CC-8). */
export type RefinementTarget = { kind: 'request'; id: string } | { kind: 'building'; id: string };

const keyOf = (t: RefinementTarget) => ['refinements', t.kind, t.id] as const;

async function fetchList(t: RefinementTarget, signal?: AbortSignal): Promise<RoofRefinement[]> {
  const res =
    t.kind === 'request'
      ? await unwrap(
          api.GET('/v1/admin/roof-requests/{requestId}/refinements', {
            params: { path: { requestId: t.id } },
            signal,
          }),
        )
      : await unwrap(
          api.GET('/v1/buildings/{buildingId}/refinements', {
            params: { path: { buildingId: t.id } },
            signal,
          }),
        );
  return res.items;
}

/** The AI reviews, newest first. Polls while one runs. */
export function useRefinements(target: RefinementTarget | undefined) {
  return useQuery({
    queryKey: target ? keyOf(target) : ['refinements', 'none'],
    queryFn: ({ signal }) => fetchList(target!, signal),
    enabled: target !== undefined,
    refetchInterval: (q) => (active(q.state.data?.[0]) ? REFINEMENT_POLL_MS : false),
  });
}

/** Starts a new AI review (the building step may get an earlier one back); it goes on top of the list. */
/** `photoIds`: building-step photos the review should see (CC-9). */
export function useStartRefinement(target: RefinementTarget, photoIds: string[] = []) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      target.kind === 'request'
        ? unwrap(
            api.POST('/v1/admin/roof-requests/{requestId}/refinements', {
              params: { path: { requestId: target.id } },
            }),
          )
        : unwrap(
            api.POST('/v1/buildings/{buildingId}/refinements', {
              params: { path: { buildingId: target.id } },
              body: { photoIds },
            }),
          ),
    onSuccess: (r: RoofRefinement) => {
      qc.setQueryData<RoofRefinement[]>(keyOf(target), (old) => [
        r,
        ...(old ?? []).filter((x) => x.id !== r.id),
      ]);
      void qc.invalidateQueries({ queryKey: keyOf(target) });
    },
  });
}

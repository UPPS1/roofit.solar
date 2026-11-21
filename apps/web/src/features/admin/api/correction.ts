'use client';

import type { CorrectionOp, MeasurementCorrection } from '@roofit/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { shouldRetry } from '@/lib/query';
import { useDebouncedValue } from '@/lib/use-debounced-value';

/** Wait this long after the last change before asking the server for a dry run (ADR 0003, FE-10.1). */
export const CORRECTION_DEBOUNCE_MS = 300;

export const correctionPreviewKey = (
  requestId: string,
  baseMeasurementId: string,
  ops: readonly CorrectionOp[],
) => ['admin', 'correction-preview', requestId, baseMeasurementId, ops] as const;

/** POST …/measurement/corrections. FE-10.1 only sends `dryRun: true`; FE-10.2 saves with `dryRun: false`. */
export function postCorrection(requestId: string, body: MeasurementCorrection, signal?: AbortSignal) {
  return unwrap(
    api.POST('/v1/admin/roof-requests/{requestId}/measurement/corrections', {
      params: { path: { requestId } },
      body,
      signal,
    }),
  );
}

/**
 * Server-computed preview of `ops` on the current measurement (dry run, nothing is saved). Debounced 300 ms;
 * keyed by the operations, so undo/redo back to a list seen before is answered from the cache, and an older
 * answer can never overwrite a newer one. While a new answer is on its way the previous one stays visible.
 */
export function useCorrectionPreview(
  requestId: string,
  baseMeasurementId: string,
  ops: readonly CorrectionOp[],
) {
  const debounced = useDebouncedValue(ops, CORRECTION_DEBOUNCE_MS);
  const enabled = debounced.length > 0;
  const query = useQuery({
    queryKey: correctionPreviewKey(requestId, baseMeasurementId, debounced),
    queryFn: ({ signal }) =>
      postCorrection(requestId, { baseMeasurementId, ops: [...debounced], dryRun: true }, signal),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    retry: shouldRetry,
  });
  const empty = ops.length === 0;
  return {
    /** Preview for the current list, or the previous one while the new answer is loading. */
    data: empty ? undefined : query.data,
    error: empty || !enabled ? null : query.error,
    /** Waiting for the debounce or the server. */
    loading: !empty && (debounced !== ops || query.isFetching),
    /** The answer (or error) belongs to exactly the current list, so its `ops[i]` paths can be trusted. */
    settled: debounced === ops && !query.isPlaceholderData,
    refetch: query.refetch,
  };
}

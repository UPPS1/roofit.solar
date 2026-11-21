'use client';

import type { LayoutParams, PanelLayout, RoofRequestDetail } from '@roofit/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';

/** GET /v1/products — panel products for the layout form. */
export function useProducts() {
  return useQuery({
    // Own key: /dev/ui caches the whole response under ['products'].
    queryKey: ['products', 'items'],
    queryFn: async ({ signal }) => (await unwrap(api.GET('/v1/products', { signal }))).items,
    staleTime: 10 * 60_000,
  });
}

/**
 * POST /v1/admin/roof-requests/{id}/layout (FE-7.1). The answer is the new current layout; it goes straight
 * into the detail query, so the map, 3D view and tables update without a reload.
 */
export function useRecomputeLayout(requestId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: LayoutParams) =>
      unwrap(
        api.POST('/v1/admin/roof-requests/{requestId}/layout', { params: { path: { requestId } }, body }),
      ),
    onSuccess: (layout: PanelLayout) => {
      qc.setQueryData<RoofRequestDetail>(['admin', 'roof-request', requestId], (old) =>
        old ? { ...old, layout, updatedAt: layout.createdAt } : old,
      );
    },
  });
}

'use client';

// CC-5: the roof preview on the building step. Nothing is stored: the layout preview answer only lives
// in the component until the customer picks another building or leaves the page.
import type { BuildingRoof, LayoutParams } from '@roofit/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';

/** GET /v1/buildings/{buildingId}/roof — measurement and default layout of one building. */
export function useBuildingRoof(buildingId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['building-roof', buildingId],
    queryFn: ({ signal }): Promise<BuildingRoof> =>
      unwrap(api.GET('/v1/buildings/{buildingId}/roof', { params: { path: { buildingId } }, signal })),
    enabled,
    staleTime: 10 * 60_000,
  });
}

/** POST /v1/buildings/{buildingId}/layout — the layout with other parameters (not saved). */
export function usePreviewLayout(buildingId: string) {
  return useMutation({
    mutationFn: (body: LayoutParams) =>
      unwrap(api.POST('/v1/buildings/{buildingId}/layout', { params: { path: { buildingId } }, body })),
  });
}

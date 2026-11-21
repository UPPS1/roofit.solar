'use client';

import type { AddressSuggestion, BuildingCandidate } from '@roofit/contracts';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';

/** Buildings near the address point, nearest first (FE-2.2). */
export function useBuildings(address: AddressSuggestion | null) {
  return useQuery({
    queryKey: ['buildings', address?.lat, address?.lng],
    queryFn: async ({ signal }): Promise<BuildingCandidate[]> => {
      const { lat, lng } = address!;
      const res = await unwrap(api.GET('/v1/buildings', { params: { query: { lat, lng } }, signal }));
      return res.items;
    },
    enabled: !!address,
    staleTime: 5 * 60_000,
  });
}

/**
 * Which building to preselect: the one chosen before (customer came back), else the one containing the
 * address point, else the nearest. null when there are no candidates.
 */
export function pickDefaultBuilding(
  items: readonly BuildingCandidate[],
  previousId?: string | null,
): string | null {
  if (previousId && items.some((b) => b.id === previousId)) return previousId;
  const inside = items.find((b) => b.containsAddressPoint);
  if (inside) return inside.id;
  let nearest: BuildingCandidate | undefined;
  for (const b of items) if (!nearest || b.distanceM < nearest.distanceM) nearest = b;
  return nearest?.id ?? null;
}

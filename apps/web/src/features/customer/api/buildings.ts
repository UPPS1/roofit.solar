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
 * Keep a previous choice or preselect a unique footprint containing the address point.
 * For an ambiguous address point, let the customer choose from the map or list.
 */
export function pickDefaultBuilding(
  items: readonly BuildingCandidate[],
  previousId?: string | null,
): string | null {
  if (previousId && items.some((b) => b.id === previousId)) return previousId;
  const matches = items.filter((b) => b.containsAddressPoint);
  return matches.length === 1 ? matches[0]!.id : null;
}

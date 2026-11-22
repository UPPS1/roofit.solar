'use client';

import { useQuery } from '@tanstack/react-query';
import type { FacadeAppearance } from '../facade';

export type KnownBuildingPhoto = {
  id: string;
  widthPx: number;
  heightPx: number;
};

export type KnownBuilding = {
  facade: FacadeAppearance;
  photos: KnownBuildingPhoto[];
};

export function knownPhotoUrl(buildingId: string, photoId: string): string {
  return `/api/v1/buildings/${encodeURIComponent(buildingId)}/known-appearance/photos/${encodeURIComponent(photoId)}`;
}

/** Saved facade and photos for one building. 404 means this building has neither. */
export function useKnownBuilding(buildingId: string) {
  return useQuery({
    queryKey: ['known-building', buildingId],
    queryFn: async ({ signal }): Promise<KnownBuilding | null> => {
      const res = await fetch(`/api/v1/buildings/${encodeURIComponent(buildingId)}/known-appearance`, {
        signal,
      });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`known appearance ${res.status}`);
      return (await res.json()) as KnownBuilding;
    },
  });
}

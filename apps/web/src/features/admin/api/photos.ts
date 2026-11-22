'use client';

import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';

/** GET /v1/admin/roof-requests/{id}/photos (AI-2, CC-7): the customer's photos, oldest first. */
export function useRoofPhotos(requestId: string | null) {
  return useQuery({
    queryKey: ['admin', 'photos', requestId],
    queryFn: async ({ signal }) =>
      (
        await unwrap(
          api.GET('/v1/admin/roof-requests/{requestId}/photos', {
            params: { path: { requestId: requestId! } },
            signal,
          }),
        )
      ).items,
    // a building-step review (CC-8) has no request and no photos
    enabled: requestId !== null,
  });
}

/** The JPEG of one photo (the session cookie goes with the image request; /api is the same origin). */
export const photoUrl = (requestId: string, photoId: string) =>
  `/api/v1/admin/roof-requests/${encodeURIComponent(requestId)}/photos/${encodeURIComponent(photoId)}`;

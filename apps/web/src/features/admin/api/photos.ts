'use client';

import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';

/** GET /v1/admin/roof-requests/{id}/photos (AI-2, CC-7): the customer's photos, oldest first. */
export function useRoofPhotos(requestId: string) {
  return useQuery({
    queryKey: ['admin', 'photos', requestId],
    queryFn: async ({ signal }) =>
      (
        await unwrap(
          api.GET('/v1/admin/roof-requests/{requestId}/photos', { params: { path: { requestId } }, signal }),
        )
      ).items,
  });
}

/** The JPEG of one photo (the session cookie goes with the image request; /api is the same origin). */
export const photoUrl = (requestId: string, photoId: string) =>
  `/api/v1/admin/roof-requests/${encodeURIComponent(requestId)}/photos/${encodeURIComponent(photoId)}`;

'use client';

import type { ObliquePhoto, ObliquePhotoList, ObliquePoseCorrection } from '@roofit/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';

const keyOf = (requestId: string) => ['admin', 'oblique', requestId] as const;

/** GET /v1/admin/roof-requests/{id}/oblique-photos (CC-11): the request's oblique photos by wall. */
export function useObliquePhotos(requestId: string) {
  return useQuery({
    queryKey: keyOf(requestId),
    queryFn: async ({ signal }) =>
      unwrap(
        api.GET('/v1/admin/roof-requests/{requestId}/oblique-photos', {
          params: { path: { requestId } },
          signal,
        }),
      ),
  });
}

/** POST …/oblique-photos: search Fotoladu again (202, the result comes in a few minutes). */
export function useRefreshOblique(requestId: string) {
  return useMutation({
    mutationFn: async () => {
      const { response, error } = await api.POST('/v1/admin/roof-requests/{requestId}/oblique-photos', {
        params: { path: { requestId } },
        // 202 has no body
        parseAs: 'text',
      });
      if (error || response.status !== 202) throw error ?? new Error(`HTTP ${response.status}`);
    },
  });
}

/** POST …/{obliquePhotoId}/pose: the admin's clicks; the corrected photo replaces the old one in the list. */
export function useCorrectPose(requestId: string, photoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (points: ObliquePoseCorrection['points']) =>
      unwrap(
        api.POST('/v1/admin/roof-requests/{requestId}/oblique-photos/{obliquePhotoId}/pose', {
          params: { path: { requestId, obliquePhotoId: photoId } },
          body: { points },
        }),
      ),
    onSuccess: (photo: ObliquePhoto) => {
      qc.setQueryData<ObliquePhotoList>(keyOf(requestId), (list) =>
        list ? { ...list, items: list.items.map((p) => (p.id === photo.id ? photo : p)) } : list,
      );
    },
  });
}

/** The house crop's JPEG (the session cookie goes with the image request; /api is the same origin). */
export const cropUrl = (requestId: string, photoId: string) =>
  `/api/v1/admin/roof-requests/${encodeURIComponent(requestId)}/oblique-photos/${encodeURIComponent(photoId)}/crop`;

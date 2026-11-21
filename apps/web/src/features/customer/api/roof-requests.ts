'use client';

import type { CreateRoofRequest } from '@roofit/contracts';
import { useMutation } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';

/** POST /v1/roof-requests (FE-3.2). 202 → { id, publicToken, measurementStatus }. */
export function useCreateRoofRequest() {
  return useMutation({
    mutationFn: (body: CreateRoofRequest) => unwrap(api.POST('/v1/roof-requests', { body })),
  });
}

/** Status page URL for a submitted request (FE-4). */
export const statusPath = (id: string, publicToken: string) =>
  `/paring/${encodeURIComponent(id)}?token=${encodeURIComponent(publicToken)}`;

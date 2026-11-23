'use client';

// Optional customer photos (AI-2, CC-7): POST /v1/roof-requests/{id}/photos?token= (multipart).
// Before sending, each photo is re-encoded in the browser as a JPEG of at most 2048 px where the
// browser can decode it: smaller uploads on mobile data, HEIC from iPhones becomes JPEG, and EXIF
// (GPS position, camera) never leaves the device. The server strips metadata again either way.
import type { RoofPhotoCapture, RoofPhotoUpload, RoofPhotoUploadResult } from '@roofit/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';

export const MAX_PHOTOS = 10;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const MAX_CLIENT_PX = 2048;

/** A JPEG ≤ 2048 px without metadata, or the original file when the browser cannot decode it. */
export async function preparePhoto(file: File): Promise<Blob> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return file; // e.g. HEIC in a browser without a decoder: the server decides
  }
  try {
    const scale = Math.min(1, MAX_CLIENT_PX / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    return blob ?? file;
  } finally {
    bitmap.close();
  }
}

/** Where the photos go: a sent request (status page, CC-7) or a building on the building step (CC-9). */
export type PhotoTarget =
  | { kind: 'request'; requestId: string; token: string }
  | { kind: 'building'; buildingId: string };

/** A photo and, from the capture guide (FE-11, CC-10), where and how it was taken. */
export type UploadItem = { file: File; capture?: RoofPhotoCapture | null };

export function useUploadPhotos(target: PhotoTarget) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: (File | UploadItem)[]): Promise<RoofPhotoUploadResult> => {
      // structural check: a File from another realm (tests, iframes) fails `instanceof File`
      const items = input.map((i): UploadItem => ('file' in i ? i : { file: i }));
      const form = new FormData();
      form.append('consent', 'true');
      for (const [i, { file }] of items.entries()) {
        const blob = await preparePhoto(file);
        // no original file names: they can carry personal details
        form.append('photos', blob, blob === file ? `foto-${i + 1}` : `foto-${i + 1}.jpg`);
      }
      // CC-10: one JSON part, one entry per photo (null where the photo has none)
      if (items.some((i) => i.capture)) {
        const captures = items.map((i) => i.capture ?? null);
        form.append('captures', new Blob([JSON.stringify(captures)], { type: 'application/json' }));
      }
      const body = form as unknown as RoofPhotoUpload;
      const bodySerializer = (b: RoofPhotoUpload) => b as unknown as FormData;
      return target.kind === 'request'
        ? unwrap(
            api.POST('/v1/roof-requests/{requestId}/photos', {
              params: { path: { requestId: target.requestId }, query: { token: target.token } },
              body,
              bodySerializer,
            }),
          )
        : unwrap(
            api.POST('/v1/buildings/{buildingId}/photos', {
              params: { path: { buildingId: target.buildingId } },
              body,
              bodySerializer,
            }),
          );
    },
    onSuccess: () => {
      // photoCount on the status page
      if (target.kind === 'request')
        void qc.invalidateQueries({ queryKey: ['roof-request-status', target.requestId] });
    },
  });
}

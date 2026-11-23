// RoofPhoto row → contract `RoofPhoto` (CC-7, CC-10). The storage key stays internal.
import type { RoofPhoto as RoofPhotoDto } from '@roofit/contracts';
import type { RoofPhoto } from '../../generated/prisma/client';
import { asCapture } from './capture';

export function toPhoto(r: RoofPhoto): RoofPhotoDto {
  return {
    id: r.id,
    createdAt: r.createdAt.toISOString(),
    expiresAt: r.expiresAt.toISOString(),
    widthPx: r.widthPx,
    heightPx: r.heightPx,
    sizeBytes: r.sizeBytes,
    // CC-10: only when the customer used the photo guide
    ...(asCapture(r.capture) ? { capture: asCapture(r.capture) } : {}),
  };
}

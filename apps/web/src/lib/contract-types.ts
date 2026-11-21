// Contract types are always imported from @roofit/contracts, never written by hand (frontend.md).
// 0.3 check: the generated types resolve inside apps/web. FE-0.2 adds the shared API client (src/lib/api.ts).
import type { RoofRequestDetail } from '@roofit/contracts';

export type { RoofRequestDetail };

/** Measurement states that end client polling (FE-4.1). */
export const FINAL_MEASUREMENT_STATUSES = [
  'measured',
  'needs_manual_review',
  'failed',
] as const satisfies ReadonlyArray<RoofRequestDetail['measurementStatus']>;

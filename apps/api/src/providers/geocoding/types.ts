// Geocoder interface (BE-3.1). The implementation is chosen with GEOCODER (fixture | inads).
import type { AddressSuggestion } from '@roofit/contracts';

export type GeocodingProvider = {
  readonly name: string;
  /** Address suggestions for a search string, at most `limit`, best first. */
  search(q: string, limit: number): Promise<AddressSuggestion[]>;
};

/** Upstream calls time out after this, so a slow source cannot hold a request open (BE-3.1). */
export const GEOCODER_TIMEOUT_MS = 3000;

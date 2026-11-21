'use client';

import type { AddressSuggestion } from '@roofit/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, unwrap } from '@/lib/api';

/** The contract requires at least 3 characters (`q` minLength). */
export const ADDRESS_MIN_CHARS = 3;
export const ADDRESS_DEBOUNCE_MS = 250;
const LIMIT = 8;

/** `value` after it has stopped changing for `delayMs`. */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

/**
 * Address suggestions for what the customer is typing. Debounced; a query that is overtaken by a newer
 * one is aborted (TanStack Query cancels it once it has no observers, because we pass `signal` on).
 */
export function useAddressSearch(input: string) {
  const q = useDebouncedValue(input.trim(), ADDRESS_DEBOUNCE_MS);
  const enabled = q.length >= ADDRESS_MIN_CHARS;
  const query = useQuery({
    queryKey: ['addresses', 'search', q.toLowerCase()],
    queryFn: async ({ signal }): Promise<AddressSuggestion[]> => {
      const res = await unwrap(
        api.GET('/v1/addresses/search', { params: { query: { q, limit: LIMIT } }, signal }),
      );
      return res.items;
    },
    enabled,
    staleTime: 5 * 60_000,
    // The customer is typing: show the error at once instead of retrying; the next keystroke tries again.
    retry: false,
    // Keep showing the previous list while the next one loads, so the dropdown doesn't flicker.
    placeholderData: (previous) => previous,
  });
  // Typing ahead of the debounce counts as loading too, so "no results" never flashes for stale input.
  const settling = input.trim() !== q;
  return { ...query, enabled, settling, query: q };
}

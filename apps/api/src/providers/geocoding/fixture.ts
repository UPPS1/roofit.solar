// In-memory geocoder (BE-3.1): no network. It knows only the addresses it is given; by default none.
import type { AddressSuggestion } from '@roofit/contracts';
import type { GeocodingProvider } from './types';

/** Case- and diacritic-insensitive substring match on the label. */
const normalise = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

export function createFixtureGeocoder(addresses: AddressSuggestion[] = []): GeocodingProvider {
  return {
    name: 'fixture',
    search(q, limit) {
      const needle = normalise(q);
      const items = addresses.filter((a) => normalise(a.label).includes(needle)).slice(0, limit);
      return Promise.resolve(items);
    },
  };
}

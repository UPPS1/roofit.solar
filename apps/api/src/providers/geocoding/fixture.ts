// Geocoder backed by the contract fixtures (BE-3.1): no network, used in development and tests.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import type { AddressSuggestion } from '@roofit/contracts';
import type { GeocodingProvider } from './types';

const require = createRequire(import.meta.url);

function loadAddresses(): AddressSuggestion[] {
  const path = require.resolve('@roofit/contracts/fixtures/addresses.json');
  return JSON.parse(readFileSync(path, 'utf8')) as AddressSuggestion[];
}

/** Case- and diacritic-insensitive substring match on the label. */
const normalise = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

export function createFixtureGeocoder(addresses: AddressSuggestion[] = loadAddresses()): GeocodingProvider {
  return {
    name: 'fixture',
    search(q, limit) {
      const needle = normalise(q);
      const items = addresses.filter((a) => normalise(a.label).includes(needle)).slice(0, limit);
      return Promise.resolve(items);
    },
  };
}

// Chooses the geocoder from the configuration (BE-3.1).
import type { Config } from '../../config';
import { createFixtureGeocoder } from './fixture';
import { createInAdsGeocoder } from './inads';
import type { GeocodingProvider } from './types';

export type { GeocodingProvider } from './types';
export { GEOCODER_TIMEOUT_MS } from './types';
export { createFixtureGeocoder } from './fixture';
export { createInAdsGeocoder, isBuildingHit, streetFirst, toSuggestions } from './inads';

export function createGeocoder(config: Config): GeocodingProvider {
  return config.geocoder === 'inads' ? createInAdsGeocoder() : createFixtureGeocoder();
}

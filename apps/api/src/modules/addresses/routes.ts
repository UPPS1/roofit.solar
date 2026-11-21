// GET /v1/addresses/search (operationId searchAddresses). BE-3.2.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { AddressSuggestion } from '@roofit/contracts';
import { TooManyRequestsError, UpstreamError } from '../../errors';
import { createCache } from '../../lib/cache';
import { createRateLimiter } from '../../lib/rate-limit';
import { createGeocoder, type GeocodingProvider } from '../../providers/geocoding';

/** Suggestions change rarely, so repeated keystrokes are served from memory (BE-3.2). */
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX = 500;
const RATE_LIMIT = { limit: 30, windowMs: 60_000 };

export type AddressRoutesOptions = { geocoder?: GeocodingProvider };

export async function addressRoutes(app: FastifyInstance, opts: AddressRoutesOptions = {}) {
  const geocoder = opts.geocoder ?? createGeocoder(app.config);
  const cache = createCache<AddressSuggestion[]>({ max: CACHE_MAX, ttlMs: CACHE_TTL_MS });
  const limiter = createRateLimiter(RATE_LIMIT);

  app.operation('searchAddresses', async (req: FastifyRequest) => {
    const { q, limit = 8 } = req.query as { q: string; limit?: number };

    const rate = limiter.check(req.ip);
    if (!rate.allowed) throw new TooManyRequestsError(rate.retryAfterSeconds, 'Too many address searches');

    const key = `${limit}:${q.trim().toLowerCase()}`;
    const cached = cache.get(key);
    if (cached !== undefined) return { items: cached };

    let items: AddressSuggestion[];
    try {
      items = await geocoder.search(q, limit);
    } catch (err) {
      if (err instanceof UpstreamError) throw err;
      throw new UpstreamError(`Geocoder ${geocoder.name} failed: ${String(err)}`);
    }

    cache.set(key, items);
    return { items };
  });
}

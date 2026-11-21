// In-ADS geocoder (Maa- ja Ruumiamet), the real implementation per ADR 0001 (BE-3.1).
//
// https://inaadress.maaamet.ee/inaadress/gazetteer?address=<q>&results=<n>
// The response is JSON; every hit has `pikkaadress` (full address) and WGS84 `viitepunkt_l`/`_b`
// (lat/lon). A building hit carries `ehak`/`ehr` codes; `tunnus` is the stable address id.
import type { AddressSuggestion } from '@roofit/contracts';
import { UpstreamError } from '../../errors';
import { GEOCODER_TIMEOUT_MS, type GeocodingProvider } from './types';

const DEFAULT_BASE_URL = 'https://inaadress.maaamet.ee/inaadress/gazetteer';

/** One In-ADS hit; every field is optional, because the source does not document a strict schema. */
type InAdsHit = {
  tunnus?: string;
  ads_oid?: string;
  pikkaadress?: string;
  taisaadress?: string;
  viitepunkt_b?: string | number;
  viitepunkt_l?: string | number;
  ehr?: string;
};

type InAdsResponse = { addresses?: InAdsHit[] };

const num = (v: string | number | undefined): number | null => {
  if (v === undefined) return null;
  const n = typeof v === 'number' ? v : Number.parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Street first, like every other label in the app ("Raekoja plats 1, Tartu linn, Tartu maakond").
 * In-ADS `pikkaadress` runs from the county down ("Tartu maakond, Tartu linn, Tartu linn, Raekoja
 * plats 1") and repeats the city for a city municipality; drop the repeat and reverse the order.
 */
export function streetFirst(label: string): string {
  const parts = label
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .filter((p, i, all) => i === 0 || p !== all[i - 1]);
  if (parts.length > 1 && /maakond$/i.test(parts[0]!)) parts.reverse();
  return parts.join(', ');
}

/** Keeps only hits that have an id, a label and a usable coordinate. */
export function toSuggestions(body: InAdsResponse): AddressSuggestion[] {
  const out: AddressSuggestion[] = [];
  for (const hit of body.addresses ?? []) {
    const id = hit.tunnus ?? hit.ads_oid;
    const raw = hit.pikkaadress ?? hit.taisaadress;
    const label = raw === undefined ? undefined : streetFirst(raw);
    const lat = num(hit.viitepunkt_b);
    const lng = num(hit.viitepunkt_l);
    if (id === undefined || label === undefined || lat === null || lng === null) continue;
    out.push({ id, label, lat, lng });
  }
  return out;
}

export function createInAdsGeocoder(
  opts: { baseUrl?: string; fetch?: typeof globalThis.fetch; timeoutMs?: number } = {},
): GeocodingProvider {
  const baseUrl = opts.baseUrl ?? DEFAULT_BASE_URL;
  const doFetch = opts.fetch ?? globalThis.fetch;
  const timeoutMs = opts.timeoutMs ?? GEOCODER_TIMEOUT_MS;

  return {
    name: 'inads',
    async search(q, limit) {
      const url = new URL(baseUrl);
      url.searchParams.set('address', q);
      url.searchParams.set('results', String(limit));
      url.searchParams.set('appartment', '1');

      const controller = new AbortController();
      const timer = setTimeout(() => {
        controller.abort();
      }, timeoutMs);
      let body: InAdsResponse;
      try {
        const res = await doFetch(url, {
          signal: controller.signal,
          headers: { accept: 'application/json' },
        });
        if (!res.ok) throw new UpstreamError(`In-ADS answered ${res.status}`);
        try {
          body = (await res.json()) as InAdsResponse;
        } catch (err) {
          if (controller.signal.aborted) throw err;
          throw new UpstreamError(`In-ADS answer was not JSON: ${String(err)}`);
        }
      } catch (err) {
        if (controller.signal.aborted) {
          throw new UpstreamError(`In-ADS did not answer in ${timeoutMs} ms`, 'UPSTREAM_TIMEOUT');
        }
        if (err instanceof UpstreamError) throw err;
        throw new UpstreamError(`In-ADS request failed: ${String(err)}`);
      } finally {
        clearTimeout(timer);
      }
      return toSuggestions(body).slice(0, limit);
    },
  };
}

// In-ADS geocoder (Maa- ja Ruumiamet), the real implementation per ADR 0001 (BE-3.1).
//
// Public gazetteer, no API key: https://inaadress.maaamet.ee/inaadress/gazetteer?address=<q>&results=<n>
// The response is JSON; every hit has `pikkaadress` (county-first) and often `ipikkaadress`
// (street-first). WGS84 is `viitepunkt_l` (lon) / `viitepunkt_b` (lat). A building hit (`liik` E /
// `liikVal` EHITISHOONE) carries the EHR code in `tunnus`.
import type { AddressSuggestion } from '@roofit/contracts';
import { UpstreamError } from '../../errors';
import { GEOCODER_TIMEOUT_MS, type GeocodingProvider } from './types';

const DEFAULT_BASE_URL = 'https://inaadress.maaamet.ee/inaadress/gazetteer';

/** One In-ADS hit; every field is optional, because the source does not document a strict schema. */
type InAdsHit = {
  tunnus?: string;
  ads_oid?: string;
  pikkaadress?: string;
  ipikkaadress?: string;
  taisaadress?: string;
  viitepunkt_b?: string | number;
  viitepunkt_l?: string | number;
  ehr?: string;
  liik?: string;
  liikVal?: string;
  onkort?: string | number;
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
 * Prefer `ipikkaadress` when the gazetteer already sent the street-first form.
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

/** Building-level hits pair with LOD2 footprints; apartments and streets do not. */
export function isBuildingHit(hit: InAdsHit): boolean {
  if (hit.onkort === '1' || hit.onkort === 1) return false;
  if (hit.liikVal !== undefined) return hit.liikVal === 'EHITISHOONE';
  if (hit.liik !== undefined) return hit.liik === 'E';
  return true;
}

function toSuggestion(hit: InAdsHit): AddressSuggestion | null {
  const id = hit.tunnus ?? hit.ads_oid;
  const raw = hit.ipikkaadress ?? hit.pikkaadress ?? hit.taisaadress;
  const label = raw === undefined ? undefined : hit.ipikkaadress !== undefined ? raw : streetFirst(raw);
  const lat = num(hit.viitepunkt_b);
  const lng = num(hit.viitepunkt_l);
  if (id === undefined || label === undefined || lat === null || lng === null) return null;
  return { id, label, lat, lng };
}

/** Keeps only hits that have an id, a label and a usable coordinate. Prefers EHITISHOONE. */
export function toSuggestions(body: InAdsResponse): AddressSuggestion[] {
  const hits = body.addresses ?? [];
  const mapped = (preferBuildings: boolean): AddressSuggestion[] => {
    const out: AddressSuggestion[] = [];
    for (const hit of hits) {
      if (preferBuildings && !isBuildingHit(hit)) continue;
      const item = toSuggestion(hit);
      if (item !== null) out.push(item);
    }
    return out;
  };
  const buildings = mapped(true);
  return buildings.length > 0 ? buildings : mapped(false);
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
      // include apartments in the gazetteer query; toSuggestions keeps EHITISHOONE first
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

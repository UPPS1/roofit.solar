// PVGIS estimate (BE-6.2, §3.5): EU JRC Photovoltaic Geographical Information System, free, no key.
// https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis
//
// One request per distinct (location, tilt, azimuth) with peakpower = 1 kWp, which gives the specific
// yield in kWh/kWp; each facet's result is that × its kWp. Responses are cached. If any request fails
// or times out, the whole layout falls back to the `simple` estimate, so a layout never mixes methods.
import { createCache, type Cache } from '../../lib/cache';
import { createSimpleEstimator } from './simple';
import type { ProductionEstimator, ProductionResult } from './types';

export const PVGIS_URL = 'https://re.jrc.ec.europa.eu/api/v5_3/PVcalc';

export type PvgisOptions = {
  baseUrl?: string;
  /** System losses in percent (§3.5: 14 % [vaikimisi]). */
  lossPercent?: number;
  /** `building`: modules integrated in the roof, like Roofit's (they run warmer); `free`: free-standing. */
  mountingPlace?: 'building' | 'free';
  /** Per request (BE-6.2: 5 s). */
  timeoutMs?: number;
  fetch?: typeof fetch;
  cache?: Cache<number>;
  fallback?: ProductionEstimator;
};

type PvgisResponse = {
  inputs?: { meteo_data?: { radiation_db?: string; year_min?: number; year_max?: number } };
  outputs?: { totals?: { fixed?: { E_y?: number } } };
};

/** Our azimuth (0 = north, clockwise) → PVGIS aspect (0 = south, −90 = east, 90 = west). */
export function pvgisAspect(azimuthDeg: number): number {
  const a = ((((azimuthDeg - 180) % 360) + 540) % 360) - 180;
  return a === -180 ? 180 : a;
}

/** Request parameters rounded so that nearby roofs share cache entries (~100 m, 1°). */
export function pvgisQuery(lat: number, lng: number, pitchDeg: number, azimuthDeg: number) {
  return {
    lat: lat.toFixed(3),
    lon: lng.toFixed(3),
    angle: String(Math.round(Math.min(Math.max(pitchDeg, 0), 90))),
    aspect: String(Math.round(pvgisAspect(azimuthDeg))),
  };
}

export function createPvgisEstimator(opts: PvgisOptions = {}): ProductionEstimator {
  const baseUrl = opts.baseUrl ?? PVGIS_URL;
  const loss = opts.lossPercent ?? 14;
  const mountingPlace = opts.mountingPlace ?? 'building';
  const timeoutMs = opts.timeoutMs ?? 5000;
  const doFetch = opts.fetch ?? fetch;
  // the same roof orientation at the same place does not change: keep results for a day
  const cache = opts.cache ?? createCache<number>({ max: 5000, ttlMs: 24 * 3600 * 1000 });
  const fallback = opts.fallback ?? createSimpleEstimator();
  let meteo = 'PVGIS-SARAH3';

  async function specificYield(q: ReturnType<typeof pvgisQuery>): Promise<number> {
    const key = `${q.lat}|${q.lon}|${q.angle}|${q.aspect}|${loss}|${mountingPlace}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const params = new URLSearchParams({
      ...q,
      peakpower: '1',
      loss: String(loss),
      mountingplace: mountingPlace,
      outputformat: 'json',
    });
    const res = await doFetch(`${baseUrl}?${params}`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`PVGIS answered ${res.status}`);
    const body = (await res.json()) as PvgisResponse;
    const ey = body.outputs?.totals?.fixed?.E_y;
    if (typeof ey !== 'number' || !Number.isFinite(ey) || ey < 0) throw new Error('PVGIS answer has no E_y');
    const m = body.inputs?.meteo_data;
    if (m?.radiation_db) meteo = `${m.radiation_db}${m.year_min ? `, ${m.year_min}–${m.year_max}` : ''}`;
    cache.set(key, ey);
    return ey;
  }

  return {
    name: 'pvgis',
    async estimate(input): Promise<ProductionResult> {
      const installed = input.facets.filter((f) => f.kwp > 0);
      try {
        const yields = await Promise.all(
          installed.map((f) => specificYield(pvgisQuery(input.lat, input.lng, f.pitchDeg, f.azimuthDeg))),
        );
        const perFacetKwh: Record<string, number> = Object.fromEntries(
          input.facets.map((f) => [f.facetId, 0]),
        );
        installed.forEach((f, i) => {
          perFacetKwh[f.facetId] = f.kwp * yields[i]!;
        });
        return {
          method: 'pvgis',
          perFacetKwh,
          assumptions:
            `PVGIS 5.3 (${meteo}), tahu kalle ja asimuut mõõtmisest, kaod ${loss}%, ` +
            `${mountingPlace === 'building' ? 'hoonesse integreeritud' : 'vabalt seisev'} paigaldus, ` +
            'asukoht hoone keskpunkt. Varjutus ainult maastikust (horisont), mitte puudest ega naabermajadest.',
        };
      } catch (err) {
        const result = await fallback.estimate(input);
        return {
          ...result,
          assumptions: `PVGIS ei vastanud (${err instanceof Error ? err.message : String(err)}), kasutati lihtsat hinnangut. ${result.assumptions}`,
        };
      }
    },
  };
}

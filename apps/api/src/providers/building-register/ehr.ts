// Building register (ehitisregister, EHR): the building's footprint at the walls ("ehitisalune pind",
// from the design) and the outline it holds ("ruumikuju", the Maa- ja Ruumiamet outline). The eave
// overhang is the gap between the two (roof-measurements.md §3.7, CC-16).
//
// Public data by building code, no key. Any failure (timeout, unknown code, changed JSON) is "no
// register data": the measurement then uses typical overhangs.
import type { BuildingRegisterAreas } from '@roofit/roof-geometry';

export const EHR_BUILDING_URL = 'https://livekluster.ehr.ee/api/building/v2/buildingData';
const TIMEOUT_MS = 5000;

export type BuildingRegister = (ehrCode: string) => Promise<BuildingRegisterAreas | null>;

const num = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** The two areas from an EHR building record, or null when it has no footprint. */
export function registerAreas(json: unknown): BuildingRegisterAreas | null {
  const ehitis = (json as { ehitis?: Record<string, unknown> } | null)?.ehitis;
  if (!ehitis || typeof ehitis !== 'object') return null;
  const basics = ehitis.ehitisePohiandmed as Record<string, unknown> | undefined;
  const footprintM2 = num(basics?.ehitisalunePind);
  if (footprintM2 === null) return null;
  const shapes = (ehitis.ehitiseKujud as { ruumikuju?: { pindala?: unknown }[] } | undefined)?.ruumikuju;
  return { footprintM2, outlineM2: num(shapes?.[0]?.pindala) };
}

export function createEhrRegister(opts: {
  baseUrl?: string;
  userAgent: string;
  fetch?: typeof fetch;
}): BuildingRegister {
  const get = opts.fetch ?? fetch;
  const base = opts.baseUrl ?? EHR_BUILDING_URL;
  return async (ehrCode) => {
    if (!/^\d{9}$/.test(ehrCode)) return null;
    try {
      const res = await get(`${base}?ehr_code=${ehrCode}`, {
        headers: { accept: 'application/json', 'user-agent': opts.userAgent },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) return null;
      return registerAreas(await res.json());
    } catch {
      return null;
    }
  };
}

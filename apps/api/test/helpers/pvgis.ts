// Replay of recorded PVGIS answers (BE-6.2): tests never call the real service.
// Record again with test/fixtures/pvgis/record.ts.
import { readFileSync } from 'node:fs';
import type { ProductionInput } from '../../src/providers/production';

export type Recording = { query: string; status: number; body: unknown };

export const recordingsFile = new URL('../fixtures/pvgis/recordings.json', import.meta.url);

const normalise = (search: string) =>
  [...new URLSearchParams(search)]
    .sort()
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

/** A fetch that answers only recorded PVGIS queries and fails loudly on anything else. */
export function replayFetch(calls: string[] = []): typeof fetch {
  const recordings = JSON.parse(readFileSync(recordingsFile, 'utf8')) as Recording[];
  const byQuery = new Map(recordings.map((r) => [normalise(r.query), r]));
  return async (input) => {
    const search = new URL(String(input)).search;
    calls.push(search);
    const hit = byQuery.get(normalise(search));
    if (!hit) throw new Error(`PVGIS query not recorded: ${search} (run test/fixtures/pvgis/record.ts)`);
    return new Response(JSON.stringify(hit.body), {
      status: hit.status,
      headers: { 'content-type': 'application/json' },
    });
  };
}

type Geometry = {
  layoutPanels: typeof import('@roofit/roof-geometry').layoutPanels;
  lod2ToRoofModel: typeof import('@roofit/roof-geometry').lod2ToRoofModel;
  measureRoof: typeof import('@roofit/roof-geometry').measureRoof;
  toWgs84: typeof import('@roofit/roof-geometry').toWgs84;
};

/**
 * The recorded scenario: Võru tn 70 (hip roof) with the default layout of `product`, located at the
 * footprint centre, plus a south and an east 30° facet of 1 kWp at the same place.
 */
export function scenarioVoru70(
  read: (p: URL, enc: 'utf8') => string,
  g: Geometry,
  product: { id: string; name: string; widthM: number; lengthM: number; powerWp: number },
) {
  const xml = read(new URL('../../test-data/raw/maaamet-lod2/voru-70-tartu.gml', import.meta.url), 'utf8');
  const model = g.lod2ToRoofModel(xml, { asOf: '2026-11-21' });
  const measurement = g.measureRoof(model);
  const layout = g.layoutPanels(model, product);
  const fp = model.footprint;
  const centre = {
    x: fp.reduce((s, p) => s + p.x, 0) / fp.length,
    y: fp.reduce((s, p) => s + p.y, 0) / fp.length,
  };
  const [lng, lat] = g.toWgs84(centre) as [number, number];
  const byId = new Map(measurement.facets.map((f) => [f.id, f]));
  const input: ProductionInput = {
    lat,
    lng,
    facets: layout.perFacet.map((pf) => ({
      facetId: pf.facetId,
      pitchDeg: byId.get(pf.facetId)!.pitchDeg,
      azimuthDeg: byId.get(pf.facetId)!.azimuthDeg,
      kwp: pf.kwp,
    })),
  };
  const extras: ProductionInput[] = [
    { lat, lng, facets: [{ facetId: 'S', pitchDeg: 30, azimuthDeg: 180, kwp: 1 }] },
    { lat, lng, facets: [{ facetId: 'E', pitchDeg: 30, azimuthDeg: 90, kwp: 1 }] },
  ];
  return { model, measurement, layout, input, extras, location: { lat, lng } };
}

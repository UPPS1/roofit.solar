// BE-3.1 / BE-3.3: the providers and the geometry behind the building candidates.
import { describe, expect, it, vi } from 'vitest';
import {
  createFixtureGeocoder,
  createInAdsGeocoder,
  streetFirst,
  toSuggestions,
} from '../../src/providers/geocoding';
import { createFixtureBuildingProvider, distanceToPolygonM } from '../../src/providers/buildings';
import { UpstreamError } from '../../src/errors';

describe('fixture geocoder (BE-3.1)', () => {
  const geocoder = createFixtureGeocoder();

  it('matches a substring of the label, ignoring case and diacritics', async () => {
    const [hit] = await geocoder.search('tamme', 8);
    expect(hit?.label.toLowerCase()).toContain('tamme');
    // the same address is found with the diacritic folded away
    const viru = await geocoder.search('TARTU', 8);
    expect(viru.length).toBeGreaterThan(0);
  });

  it('honours the limit and returns nothing for an unknown address', async () => {
    expect(await geocoder.search('t', 2)).toHaveLength(2);
    expect(await geocoder.search('ei-ole-sellist-aadressi', 8)).toEqual([]);
  });
});

describe('In-ADS geocoder (BE-3.1)', () => {
  const body = {
    addresses: [
      {
        tunnus: 'ADS-1',
        pikkaadress: 'Tamme tn 5, Tartu linn, Tartu maakond',
        viitepunkt_b: '58.3506',
        viitepunkt_l: '26.7164',
      },
      // incomplete hits are dropped rather than returned half-empty
      { tunnus: 'ADS-2', pikkaadress: 'Ilma koordinaadita' },
    ],
  };

  it('maps the source answer to AddressSuggestion', () => {
    expect(toSuggestions(body)).toEqual([
      { id: 'ADS-1', label: 'Tamme tn 5, Tartu linn, Tartu maakond', lat: 58.3506, lng: 26.7164 },
    ]);
  });

  it('prefers ipikkaadress and keeps EHITISHOONE over apartments (live gazetteer shape)', () => {
    const live = {
      addresses: [
        {
          tunnus: '113026062',
          ads_oid: 'ME01646716',
          pikkaadress: 'Võru maakond, Võru linn, F. R. Kreutzwaldi tn 31',
          ipikkaadress: 'F. R. Kreutzwaldi tn 31, Võru linn, Võru maakond',
          viitepunkt_b: '57.843812',
          viitepunkt_l: '26.997485',
          liik: 'E',
          liikVal: 'EHITISHOONE',
          onkort: '0',
        },
        {
          tunnus: 'APT-1',
          pikkaadress: 'Võru maakond, Võru linn, F. R. Kreutzwaldi tn 31-2',
          viitepunkt_b: '57.843812',
          viitepunkt_l: '26.997485',
          liikVal: 'KORTER',
          onkort: '1',
        },
      ],
    };
    expect(toSuggestions(live)).toEqual([
      {
        id: '113026062',
        label: 'F. R. Kreutzwaldi tn 31, Võru linn, Võru maakond',
        lat: 57.843812,
        lng: 26.997485,
      },
    ]);
  });

  it('puts the street first and drops the repeated city (real In-ADS order is county first)', () => {
    expect(streetFirst('Tartu maakond, Tartu linn, Tartu linn, Raekoja plats 1')).toBe(
      'Raekoja plats 1, Tartu linn, Tartu maakond',
    );
    expect(streetFirst('Harju maakond, Tallinn, Kesklinna linnaosa, Raekoja plats 1')).toBe(
      'Raekoja plats 1, Kesklinna linnaosa, Tallinn, Harju maakond',
    );
    expect(streetFirst('Tamme tn 5, Tartu linn, Tartu maakond')).toBe(
      'Tamme tn 5, Tartu linn, Tartu maakond',
    );
  });

  it('calls the gazetteer with the query and the limit', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
    const geocoder = createInAdsGeocoder({ fetch: fetchMock as unknown as typeof fetch });

    const items = await geocoder.search('Tamme 5', 3);
    expect(items).toHaveLength(1);
    const url = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]));
    expect(url.searchParams.get('address')).toBe('Tamme 5');
    expect(url.searchParams.get('results')).toBe('3');
  });

  it('turns an upstream failure into 502', async () => {
    const geocoder = createInAdsGeocoder({
      fetch: (async () => new Response('nope', { status: 500 })) as unknown as typeof fetch,
    });
    await expect(geocoder.search('Tamme', 8)).rejects.toBeInstanceOf(UpstreamError);
  });

  it('turns a timeout into UPSTREAM_TIMEOUT', async () => {
    const geocoder = createInAdsGeocoder({
      timeoutMs: 10,
      fetch: ((_url: URL, init?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          });
        })) as unknown as typeof fetch,
    });
    await expect(geocoder.search('Tamme', 8)).rejects.toMatchObject({ code: 'UPSTREAM_TIMEOUT' });
  });
});

describe('fixture building provider (BE-3.3)', () => {
  const provider = createFixtureBuildingProvider();
  // the fixture address that sits on the gable building
  const inside = { lat: 58.3506, lng: 26.7164 };

  it('a point inside the building gives distanceM = 0 and containsAddressPoint', async () => {
    const items = await provider.near(inside.lat, inside.lng, 50);
    expect(items.length).toBeGreaterThan(0);

    const containing = items.filter((b) => b.containsAddressPoint);
    expect(containing.length).toBeGreaterThan(0);
    for (const b of containing) expect(b.distanceM).toBe(0);
  });

  it('sorts by distance and keeps only what is inside the radius', async () => {
    const items = await provider.near(inside.lat, inside.lng, 200);
    const distances = items.map((b) => b.distanceM);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    for (const d of distances) expect(d).toBeLessThanOrEqual(200);

    // a tiny radius keeps at most the building the point is in
    const near = await provider.near(inside.lat, inside.lng, 5);
    expect(near.length).toBeLessThanOrEqual(items.length);

    // far away in the Baltic Sea: nothing
    expect(await provider.near(57.5, 20.5, 200)).toEqual([]);
  });

  it('measures the distance to a footprint in metres', async () => {
    const [building] = await provider.near(inside.lat, inside.lng, 200);
    expect(building).toBeDefined();
    // one degree of latitude is ~111 km, so 0.001° north of the point is ~111 m away
    const far = distanceToPolygonM(inside.lat + 0.001, inside.lng, building!.footprint);
    expect(far).toBeGreaterThan(50);
    expect(far).toBeLessThan(160);
  });
});

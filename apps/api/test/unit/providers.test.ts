// BE-3.1: the In-ADS geocoder: answer mapping, label order, errors.
import { describe, expect, it, vi } from 'vitest';
import { createInAdsGeocoder, streetFirst, toSuggestions } from '../../src/providers/geocoding';
import { UpstreamError } from '../../src/errors';

describe('In-ADS geocoder (BE-3.1)', () => {
  const body = {
    addresses: [
      {
        tunnus: 'ADS-1',
        pikkaadress: 'Tänav 1, B linn, A maakond',
        viitepunkt_b: '58.6',
        viitepunkt_l: '25',
      },
      // incomplete hits are dropped rather than returned half-empty
      { tunnus: 'ADS-2', pikkaadress: 'Ilma koordinaadita' },
    ],
  };

  it('maps the source answer to AddressSuggestion', () => {
    expect(toSuggestions(body)).toEqual([{ id: 'ADS-1', label: 'Tänav 1, B linn, A maakond', lat: 58.6, lng: 25 }]);
  });

  it('prefers ipikkaadress and keeps EHITISHOONE over apartments (live gazetteer shape)', () => {
    const live = {
      addresses: [
        {
          tunnus: 'ADS-3',
          ads_oid: 'ME-3',
          pikkaadress: 'A maakond, B linn, Tänav 3',
          ipikkaadress: 'Tänav 3, B linn, A maakond',
          viitepunkt_b: '58.6',
          viitepunkt_l: '25',
          liik: 'E',
          liikVal: 'EHITISHOONE',
          onkort: '0',
        },
        {
          tunnus: 'APT-1',
          pikkaadress: 'A maakond, B linn, Tänav 3-2',
          viitepunkt_b: '58.6',
          viitepunkt_l: '25',
          liikVal: 'KORTER',
          onkort: '1',
        },
      ],
    };
    expect(toSuggestions(live)).toEqual([{ id: 'ADS-3', label: 'Tänav 3, B linn, A maakond', lat: 58.6, lng: 25 }]);
  });

  it('puts the street first and drops the repeated city (real In-ADS order is county first)', () => {
    expect(streetFirst('A maakond, B linn, B linn, Tänav 1')).toBe('Tänav 1, B linn, A maakond');
    expect(streetFirst('A maakond, B, C linnaosa, Tänav 1')).toBe('Tänav 1, C linnaosa, B, A maakond');
    expect(streetFirst('Tänav 1, B linn, A maakond')).toBe('Tänav 1, B linn, A maakond');
  });

  it('calls the gazetteer with the query and the limit', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
    const geocoder = createInAdsGeocoder({ fetch: fetchMock as unknown as typeof fetch });

    const items = await geocoder.search('Tänav 1', 3);
    expect(items).toHaveLength(1);
    const url = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]));
    expect(url.searchParams.get('address')).toBe('Tänav 1');
    expect(url.searchParams.get('results')).toBe('3');
  });

  it('turns an upstream failure into 502', async () => {
    const geocoder = createInAdsGeocoder({
      fetch: (async () => new Response('nope', { status: 500 })) as unknown as typeof fetch,
    });
    await expect(geocoder.search('Tänav', 8)).rejects.toBeInstanceOf(UpstreamError);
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
    await expect(geocoder.search('Tänav', 8)).rejects.toMatchObject({ code: 'UPSTREAM_TIMEOUT' });
  });
});

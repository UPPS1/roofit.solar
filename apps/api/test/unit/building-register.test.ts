// CC-16: the building register's footprint and outline for the eave overhang.
import { describe, expect, it } from 'vitest';
import { createEhrRegister, registerAreas } from '../../src/providers/building-register/ehr';

const record = {
  ehitis: {
    ehitisePohiandmed: { ehitisalunePind: 186.0, maxKorrusteArv: 2 },
    ehitiseKujud: { ruumikuju: [{ pindala: '197.6', geometry: { type: 'Polygon', coordinates: [] } }] },
  },
};

describe('building register (EHR)', () => {
  it('reads the footprint at the walls and the outline', () => {
    expect(registerAreas(record)).toEqual({ footprintM2: 186, outlineM2: 197.6 });
    expect(registerAreas({ ehitis: { ehitisePohiandmed: { ehitisalunePind: 0 } } })).toBeNull();
    expect(registerAreas({ error: 'not found' })).toBeNull();
    expect(registerAreas(null)).toBeNull();
  });

  it('asks by building code only and turns every failure into no data', async () => {
    const urls: string[] = [];
    const ok = createEhrRegister({
      userAgent: 'roofit.solar',
      baseUrl: 'https://register.test/building',
      fetch: (async (url: string) => {
        urls.push(url);
        return new Response(JSON.stringify(record), { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(await ok('117007137')).toEqual({ footprintM2: 186, outlineM2: 197.6 });
    expect(urls).toEqual(['https://register.test/building?ehr_code=117007137']);
    expect(await ok('ehr-1; drop')).toBeNull();
    const down = createEhrRegister({
      userAgent: 'roofit.solar',
      fetch: (async () => {
        throw new Error('ECONNRESET');
      }) as unknown as typeof fetch,
    });
    expect(await down('117007137')).toBeNull();
    const missing = createEhrRegister({
      userAgent: 'roofit.solar',
      fetch: (async () => new Response('nope', { status: 404 })) as unknown as typeof fetch,
    });
    expect(await missing('117007137')).toBeNull();
  });
});

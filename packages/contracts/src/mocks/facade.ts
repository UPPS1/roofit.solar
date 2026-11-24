// CC-12 mocks: the facade reading of a request. Nothing is stored until it is read; Pilliroo 11 reads
// as the fixture, another request with photos gets a plain reading without openings.
import type { FacadeAppearance } from '../generated/aliases';
import pillirooJson from '../../fixtures/facades/pilliroo-11.json';

const pilliroo = pillirooJson as unknown as FacadeAppearance;

let byRequest = new Map<string, FacadeAppearance>();
let pillirooRequestId = '';

export function resetFacades(pillirooId: string): void {
  byRequest = new Map();
  pillirooRequestId = pillirooId;
}

export function facadeOf(requestId: string): FacadeAppearance | undefined {
  const saved = byRequest.get(requestId);
  return saved ? structuredClone(saved) : undefined;
}

/** What the API would read; the caller has checked that there is something to read. */
export function readFacade(requestId: string, photoCount: number): FacadeAppearance {
  const reading: FacadeAppearance =
    requestId === pillirooRequestId
      ? structuredClone(pilliroo)
      : {
          summary: 'Fassaadi esialgne hinnang fotode järgi.',
          confidence: 0.3,
          note: 'Seinte nurki fotodel ei leitud, avad on hinnangulised.',
          wallColor: '#dedbd2',
          roofColor: '#6a6e72',
          eaveOverhangM: 0,
          eaves: [],
          shelters: [],
          photoCount,
          walls: [],
        };
  byRequest.set(requestId, reading);
  return structuredClone(reading);
}

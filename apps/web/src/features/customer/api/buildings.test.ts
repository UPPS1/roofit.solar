import type { BuildingCandidate } from '@roofit/contracts';
import { describe, expect, it } from 'vitest';
import { pickDefaultBuilding } from './buildings';

const square = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
    ],
  ],
};
const b = (id: string, distanceM: number, containsAddressPoint = false): BuildingCandidate => ({
  id,
  footprint: square,
  areaM2: 100,
  distanceM,
  containsAddressPoint,
});

describe('pickDefaultBuilding (FE-2.2)', () => {
  it('prefers the building that contains the address point', () => {
    expect(pickDefaultBuilding([b('shed', 3), b('house', 0, true)])).toBe('house');
  });

  it('leaves the choice to the customer when the address point misses every building', () => {
    expect(pickDefaultBuilding([b('far', 30), b('near', 8), b('mid', 15)])).toBeNull();
  });

  it('leaves the choice to the customer when footprints overlap at the address point', () => {
    expect(pickDefaultBuilding([b('annex', 0, true), b('house', 0, true)])).toBeNull();
  });

  it('keeps an earlier choice when it is still a candidate', () => {
    expect(pickDefaultBuilding([b('house', 0, true), b('garage', 12)], 'garage')).toBe('garage');
    expect(pickDefaultBuilding([b('house', 0, true)], 'gone')).toBe('house');
  });

  it('returns null without candidates', () => {
    expect(pickDefaultBuilding([])).toBeNull();
  });
});

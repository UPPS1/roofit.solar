// Builder's dimensions of Loode tn 3 (CC-16): walls stand in from the roof outline by the overhangs.
import type { RoofMeasurement } from '@roofit/contracts';
import facadeJson from '@roofit/contracts/fixtures/facades/loode-3-karksi.json';
import measurementJson from '@roofit/contracts/fixtures/measurements/loode-3-karksi.json';
import { describe, expect, it } from 'vitest';
import type { FacadeAppearance } from '@/features/customer/facade';
import { builderCsv, builderDims } from './dims';

const m = measurementJson as RoofMeasurement;
const facade = facadeJson as FacadeAppearance;

describe('builderDims (Loode tn 3)', () => {
  const walls = builderDims(m, facade);
  const wall = (id: string) => walls.find((w) => w.id === id)!;

  it('the west gable is 8.94 m between its corners, as on the drawing (11.14 m roof, 1.1 m eaves)', () => {
    const gable = wall('W-5').wallM + wall('W-7').wallM;
    expect(wall('W-5').outlineM + wall('W-7').outlineM).toBeCloseTo(11.2, 1);
    // the LOD2 west edge is 11.21 m (E-3 11.14 m): 11.21 - 2 × 1.1
    expect(Math.abs(gable - 8.94)).toBeLessThan(0.1);
    expect(wall('W-5').overhangM).toBeCloseTo(0.62, 2); // 0.615 rounded to cm
  });

  it('the long sides carry the 1.1 m eave and lose the 0.615 m verge at the west end', () => {
    expect(wall('S-2').overhangM).toBe(1.1);
    expect(wall('S-2').wallM).toBeLessThan(wall('S-2').outlineM - 0.6);
    // the gable rises from the eave to the ridge
    expect(wall('W-5').topHeightM).toBeGreaterThan(wall('W-5').eaveHeightM + 3);
  });

  it('openings keep their size in metres and sit on the wall', () => {
    const openings = walls.flatMap((w) => w.openings.map((o) => ({ w, o })));
    expect(openings.length).toBe(facade.walls.reduce((n, w) => n + w.openings.length, 0));
    for (const { w, o } of openings) {
      expect(o.widthM).toBeGreaterThan(0.3);
      expect(o.widthM).toBeLessThan(5);
      if (!o.gable) expect(o.fromCornerM + o.widthM).toBeLessThanOrEqual(w.wallM + 0.7);
    }
  });

  it('without a facade, one wall per eave and rake and no openings', () => {
    const plain = builderDims(m, null);
    expect(plain.length).toBe(m.edges.filter((e) => e.type === 'eave' || e.type === 'rake').length);
    expect(plain.every((w) => w.openings.length === 0)).toBe(true);
  });

  it('CSV: a header, a row per wall, opening and measurement, decimal comma', () => {
    const csv = builderCsv(
      walls.slice(0, 1),
      [{ label: 'Mõõt 1', lengthM: 1.234, horizontalM: 1, verticalM: 0.5 }],
      {
        wall: 'sein',
        opening: 'ava',
        measure: 'mõõt',
        header: 'h',
      },
    );
    const rows = csv.trim().split('\n');
    expect(rows[0]).toBe('h');
    expect(rows[1]).toMatch(/^sein;/);
    expect(rows.at(-1)).toBe('mõõt;Mõõt 1;;1,23;1,00;;0,50;;;');
  });
});

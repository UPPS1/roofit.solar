import type { RoofMeasurement } from '@roofit/contracts';
import gable from '@roofit/contracts/fixtures/measurements/gable-10x8-30.json';
import hip from '@roofit/contracts/fixtures/measurements/hip-12x8-25.json';
import lShape from '@roofit/contracts/fixtures/measurements/l-shape-valley.json';
import pilliroo from '@roofit/contracts/fixtures/measurements/pilliroo-11.json';
import { describe, expect, it } from 'vitest';
import {
  measureParts,
  measurementProjection,
  metresPerDegree,
  heightLookup,
  type Vec3,
} from './plan-geometry';

const fixtures = {
  'gable-10x8-30': gable,
  'hip-12x8-25': hip,
  'l-shape-valley': lShape,
  'pilliroo-11': pilliroo,
} as unknown as Record<string, RoofMeasurement>;

describe('plan geometry', () => {
  it('uses WGS84 degree lengths (≈111,4 km / 58,5 km per degree at 58,4° N)', () => {
    const k = metresPerDegree(58.4);
    expect(k.lat).toBeCloseTo(111_385, -1);
    expect(k.lon).toBeCloseTo(58_474, -1);
  });

  it('measureParts splits a distance into horizontal and vertical parts', () => {
    expect(measureParts([0, 0, 0], [3, 4, 0])).toEqual({ total: 5, horizontal: 3, vertical: 4 });
  });

  // The 3D point-to-point tool measures in this local frame; it must agree with the API's EPSG:3301 lengths.
  it.each(Object.entries(fixtures))('%s: every edge measured in 3D matches the API length', (_name, m) => {
    const project = measurementProjection(m);
    const heightAt = heightLookup(m);
    for (const e of m.edges) {
      const [a, b] = e.line.coordinates;
      const world = (p: readonly number[]): Vec3 => {
        const [x, y] = project(p);
        return [x, heightAt(p, e.facetIds), -y];
      };
      const measured = measureParts(world(a!), world(b!)).total;
      expect(Math.abs(measured - e.lengthM), `${e.id} ${e.type}`).toBeLessThan(0.01 + e.lengthM * 0.0005);
    }
  });
});

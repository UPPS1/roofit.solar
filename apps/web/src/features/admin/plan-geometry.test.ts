import type { RoofMeasurement } from '@roofit/contracts';
import gable from '@roofit/contracts/fixtures/measurements/gable-10x8-30.json';
import hip from '@roofit/contracts/fixtures/measurements/hip-12x8-25.json';
import lShape from '@roofit/contracts/fixtures/measurements/l-shape-valley.json';
import pilliroo from '@roofit/contracts/fixtures/measurements/pilliroo-11.json';
import { describe, expect, it } from 'vitest';
import {
  closestOnSegment,
  localFrame,
  measureParts,
  measurementFrame,
  measurementProjection,
  metresPerDegree,
  heightLookup,
  snapPoint,
  snapTargets,
  type Vec3,
  type XY,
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

describe('correction mode plan helpers (FE-10.1)', () => {
  it('localFrame: unproject inverts project (sub-millimetre)', () => {
    const { project, unproject } = localFrame(24.5722, 58.3654);
    const p: XY = [12.34, -5.67];
    const [x, y] = project(unproject(p));
    expect(x).toBeCloseTo(p[0], 6);
    expect(y).toBeCloseTo(p[1], 6);
  });

  it('measurementFrame uses the same centre as measurementProjection', () => {
    const m = fixtures['pilliroo-11']!;
    const a = measurementProjection(m);
    const { project, unproject } = measurementFrame(m);
    for (const f of m.facets) {
      for (const c of f.polygon.coordinates[0]!) {
        expect(project(c)).toEqual(a(c));
        const back = unproject(project(c));
        expect(back[0]).toBeCloseTo(c[0]!, 10);
        expect(back[1]).toBeCloseTo(c[1]!, 10);
      }
    }
  });

  it('a 0,5 m move east in the local plane is 0,5 m in WGS84 metres', () => {
    const m = fixtures['pilliroo-11']!;
    const { project, unproject } = measurementFrame(m);
    const v = m.facets[0]!.polygon.coordinates[0]![0]!;
    const [x, y] = project(v);
    const to = unproject([x + 0.5, y]);
    const k = metresPerDegree(v[1]!);
    expect((to[0] - v[0]!) * k.lon).toBeCloseTo(0.5, 3);
    expect(to[1]).toBeCloseTo(v[1]!, 9);
  });

  it('closestOnSegment clamps to the segment ends', () => {
    expect(closestOnSegment([5, 3], [0, 0], [10, 0])).toEqual([5, 0]);
    expect(closestOnSegment([-4, 1], [0, 0], [10, 0])).toEqual([0, 0]);
    expect(closestOnSegment([2, 2], [1, 1], [1, 1])).toEqual([1, 1]);
  });

  const square: XY[] = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
    [0, 0],
  ];

  it('snapPoint prefers a vertex, then an edge, else leaves the point', () => {
    const targets = snapTargets([square], [100, 100]);
    expect(snapPoint([9.8, 0.15], targets, 0.3)).toEqual({ point: [10, 0], kind: 'vertex' });
    expect(snapPoint([5, 0.2], targets, 0.3)).toEqual({ point: [5, 0], kind: 'edge' });
    expect(snapPoint([5, 5], targets, 0.3)).toEqual({ point: [5, 5], kind: 'none' });
  });

  it('snapTargets leaves out the moving vertex and the edges that end in it', () => {
    const t = snapTargets([square], [10, 10]);
    expect(t.vertices).toEqual([
      [0, 0],
      [10, 0],
      [0, 10],
    ]);
    expect(t.segments).toEqual([
      [
        [0, 0],
        [10, 0],
      ],
      [
        [0, 10],
        [0, 0],
      ],
    ]);
    // the vertex never snaps back onto its own old position
    expect(snapPoint([10.1, 10.1], t, 0.3).kind).toBe('none');
  });
});

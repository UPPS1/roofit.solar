// Domain rule §3.6: equal gable slopes unless a signal says otherwise.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lod2ToRoofModel } from '../src/adapters/lod2-ee';
import { equalizeGables } from '../src/gable-symmetry';
import { measureRoof } from '../src/measure';
import type { RoofModel, Vec3 } from '../src/types';

const tan = (d: number) => Math.tan((d * Math.PI) / 180);
const p = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

/**
 * A 10 m long gable with the ridge at y = 0, 30° slopes. The south slope reaches `south` m out from the
 * ridge in plan, the north one `north` m. `withHip` adds a triangle sharing the south eave corner.
 */
function gable(south: number, north: number, pitchN = 30, ridge = 7): RoofModel {
  const zs = ridge - south * tan(30);
  const zn = ridge - north * tan(pitchN);
  return {
    facets: [
      { id: 'S', vertices: [p(0, -south, zs), p(10, -south, zs), p(10, 0, ridge), p(0, 0, ridge)] },
      { id: 'N', vertices: [p(0, 0, ridge), p(10, 0, ridge), p(10, north, zn), p(0, north, zn)] },
    ],
    obstacles: [],
    footprint: [p(0, -south, 0), p(10, -south, 0), p(10, north, 0), p(0, north, 0)],
    groundZ: 0,
    source: { provider: 'test', quality: 'high', capturedAt: null },
  };
}
const slope = (m: RoofModel, id: string) => {
  const f = m.facets.find((x) => x.id === id)!;
  const top = Math.max(...f.vertices.map((v) => v.z));
  const low = f.vertices.filter((v) => v.z < top - 0.01);
  const hi = f.vertices.find((v) => v.z >= top - 0.01)!;
  return Math.hypot(low[0]!.y - hi.y, low[0]!.z - hi.z);
};

describe('equal gable slopes (§3.6)', () => {
  it('cuts the slightly longer slope back to the shorter one, eave and outline moving up the slope', () => {
    const { model, changes } = equalizeGables(gable(6.4, 6.0));
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ facetId: 'S', partnerId: 'N' });
    expect(slope(model, 'S')).toBeCloseTo(slope(model, 'N'), 2);
    expect(changes[0]!.shiftM).toBeCloseTo(0.4, 2);
    expect(Math.min(...model.footprint.map((v) => v.y))).toBeCloseTo(-6.0, 2);
    // measured: both slopes the same area now
    const m = measureRoof(model);
    expect(m.facets[0]!.areaSlopedM2).toBeCloseTo(m.facets[1]!.areaSlopedM2, 1);
  });

  it('keeps a real asymmetry (more than 15 %), different pitches and an already equal gable', () => {
    expect(equalizeGables(gable(6, 4)).changes).toHaveLength(0); // veranda under a long slope
    expect(equalizeGables(gable(6.4, 6.0, 40)).changes).toHaveLength(0); // 30° against 40°
    expect(equalizeGables(gable(6, 6)).changes).toHaveLength(0);
  });

  it('leaves an eave corner that another facet uses (a hip) alone', () => {
    const g = gable(6.4, 6.0);
    const corner = g.facets[0]!.vertices[1]!;
    g.facets.push({ id: 'H', vertices: [{ ...corner }, p(12, -3, 3), p(10, 0, 7)] });
    expect(equalizeGables(g).changes).toHaveLength(0);
  });

  it('Loode tn 3 (LOD2): the 8.7 m south slope becomes 8.1 m like the north one; false keeps LOD2', () => {
    const gml = readFileSync(
      new URL('../../../tools/fixtures/data/loode-3-karksi.gml', import.meta.url),
      'utf8',
    );
    const rakes = (m: ReturnType<typeof measureRoof>) =>
      m.edges.filter((e) => e.type === 'rake').map((e) => Math.round(e.lengthM * 10) / 10);
    const raw = measureRoof(lod2ToRoofModel(gml, { asOf: '2026-11-24', equalGables: false }));
    const fixed = measureRoof(lod2ToRoofModel(gml, { asOf: '2026-11-24' }));
    expect(rakes(raw)).toEqual(expect.arrayContaining([8.1, 8.7]));
    // LOD2: 8.1, 8.1 (north) and 8.7, 8.7 (south); equal: all four 8.1
    expect(rakes(fixed).sort()).toEqual([8.1, 8.1, 8.1, 8.1]);
    expect(fixed.warnings.map((w) => w.code)).toContain('GEOMETRY_REPAIRED');
  });
});

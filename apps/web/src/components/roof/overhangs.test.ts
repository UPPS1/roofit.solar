// CC-16: which overhang each eave and rake gets in the 3D views (roof-measurements.md §3.7).
import type { Edge } from '@roofit/contracts';
import { describe, expect, it } from 'vitest';
import { buildRoofShell } from '@/features/customer/roof-shell';
import { edgeKeyOf, overhangsByEdge, TYPICAL_OVERHANG } from './overhangs';
import { vertexKey } from './plan-geometry';

const P = {
  sw: [25.0, 58.0],
  se: [25.0002, 58.0],
  ne: [25.0002, 58.0001],
  nw: [25.0, 58.0001],
  rw: [25.0, 58.00005],
  g: [25.0003, 58.0],
} as const;
const edge = (
  id: string,
  type: Edge['type'],
  a: readonly number[],
  b: readonly number[],
  facet: string,
  overhangM?: number,
): Edge => ({
  id,
  type,
  line: { type: 'LineString', coordinates: [[...a], [...b]] },
  lengthM: 10,
  facetIds: [facet],
  ...(overhangM === undefined ? {} : { overhangM }),
});
const facets = [
  { id: 'S', pitchDeg: 30 },
  { id: 'N', pitchDeg: 30 },
  { id: 'G', pitchDeg: 0 },
];

describe('overhangsByEdge', () => {
  it('photos measured > photos guess > the measurement > typical', () => {
    const edges = [
      edge('E1', 'eave', P.sw, P.se, 'S', 0.29),
      edge('E2', 'eave', P.nw, P.ne, 'N', 0.29),
      edge('E3', 'rake', P.sw, P.rw, 'S', 0.17),
      edge('E4', 'rake', P.se, P.ne, 'S', 0), // measured: no overhang
      edge('E5', 'eave', P.se, P.g, 'G'), // flat, measured before CC-16
      edge('E6', 'ridge', P.rw, P.se, 'S'),
    ];
    const plain = overhangsByEdge(edges, facets);
    expect(plain[edgeKeyOf(P.sw, P.se)]).toBe(0.29);
    expect(plain[edgeKeyOf(P.sw, P.rw)]).toBe(0.17);
    expect(plain[edgeKeyOf(P.se, P.ne)]).toBe(0);
    expect(plain[edgeKeyOf(P.se, P.g)]).toBe(TYPICAL_OVERHANG.flat);
    expect(plain[edgeKeyOf(P.rw, P.se)]).toBeUndefined();

    const photos = overhangsByEdge(edges, facets, {
      eaveOverhangM: 0.6,
      eaves: [{ edgeKey: edgeKeyOf(P.nw, P.ne), overhangM: 1.1 }],
    });
    expect(photos[edgeKeyOf(P.nw, P.ne)]).toBe(1.1); // measured on a photo
    expect(photos[edgeKeyOf(P.sw, P.se)]).toBe(0.6); // the photos' guess
    expect(photos[edgeKeyOf(P.sw, P.rw)]).toBeCloseTo(0.36, 6); // a rake: 0.6 of it
    expect(photos[edgeKeyOf(P.se, P.ne)]).toBe(0); // measured none stays none
    expect(photos[edgeKeyOf(P.se, P.g)]).toBe(TYPICAL_OVERHANG.flat); // a flat roof's edge is not guessed
  });

  it('the walls stand in from the roof by the overhangs; the roof stays', () => {
    // a 10 × 8 m plan box: eaves north and south 1.1 m, rakes west and east 0.6 m
    const ring = [
      { key: 'a', x: 0, y: 0, z: 3 },
      { key: 'b', x: 10, y: 0, z: 3 },
      { key: 'c', x: 10, y: 8, z: 3 },
      { key: 'd', x: 0, y: 8, z: 3 },
    ];
    const shell = buildRoofShell(
      [{ id: 'F', ring }],
      [
        { type: 'eave', a: 'a', b: 'b' },
        { type: 'eave', a: 'c', b: 'd' },
        { type: 'rake', a: 'b', b: 'c' },
        { type: 'rake', a: 'd', b: 'a' },
      ],
      0,
      { 'a|b': 1.1, 'c|d': 1.1, 'b|c': 0.6, 'a|d': 0.6 },
    );
    const a = shell.walls.get('a')!;
    const c = shell.walls.get('c')!;
    expect(a.x).toBeCloseTo(0.6, 6);
    expect(a.y).toBeCloseTo(1.1, 6);
    expect(c.y - a.y).toBeCloseTo(8 - 2.2, 6); // the gable wall: 8 m roof, 5.8 m wall
    expect(shell.facets[0]!.top.map((p) => [p.x, p.y])).toEqual(ring.map((p) => [p.x, p.y]));
    expect(vertexKey([25, 58])).toBe('25.00000000,58.00000000');
  });
});

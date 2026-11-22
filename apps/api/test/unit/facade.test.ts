import { describe, expect, it } from 'vitest';
import { applyGuess } from '../../src/facade/apply';
import type { FacadeWall } from '../../src/facade/types';
import { clampOpening, exteriorWalls } from '../../src/facade/walls';

const square = [
  [24, 58],
  [24.001, 58],
  [24.001, 58.001],
  [24, 58.001],
  [24, 58],
];

describe('exterior walls', () => {
  it('keeps the four outer edges of one rectangular facet and drops nothing shared', () => {
    const walls = exteriorWalls([{ polygon: { coordinates: [square] }, vertexHeightsM: [4, 4, 4, 4, 4] }]);
    expect(walls).toHaveLength(4);
    expect(walls.every((w) => w.heightM === 4)).toBe(true);
    expect(walls.every((w) => w.lengthM > 50 && w.lengthM < 120)).toBe(true);
    const buckets = walls.map((w) => (Math.round(w.facingDeg / 90) * 90) % 360);
    expect(new Set(buckets)).toEqual(new Set([0, 90, 180, 270]));
  });

  it('sends the eave and the gable rectangle, not the sloping rake', () => {
    const sw: [number, number] = [24, 58];
    const se: [number, number] = [24.0002, 58];
    const rw: [number, number] = [24, 58.00005];
    const re: [number, number] = [24.0002, 58.00005];
    const nw: [number, number] = [24, 58.0001];
    const ne: [number, number] = [24.0002, 58.0001];
    const line = (a: [number, number], b: [number, number]) => ({ coordinates: [a, b] });
    const walls = exteriorWalls(
      [
        { polygon: { coordinates: [[sw, se, re, rw, sw]] }, vertexHeightsM: [3, 3, 6, 6, 3] },
        { polygon: { coordinates: [[ne, nw, rw, re, ne]] }, vertexHeightsM: [3, 3, 6, 6, 3] },
      ],
      [
        { type: 'eave', line: line(sw, se) },
        { type: 'eave', line: line(ne, nw) },
        { type: 'ridge', line: line(rw, re) },
        { type: 'rake', line: line(rw, sw) },
        { type: 'rake', line: line(re, se) },
        { type: 'rake', line: line(rw, nw) },
        { type: 'rake', line: line(re, ne) },
      ],
    );
    expect(walls).toHaveLength(4);
    expect(walls.every((w) => w.heightM === 3)).toBe(true);
  });

  it('ignores an edge that two facets share', () => {
    const right = square.map(([lon, lat]) => [lon! + 0.001, lat!] as [number, number]);
    const walls = exteriorWalls([
      { polygon: { coordinates: [square] }, vertexHeightsM: [4, 4, 4, 4, 4] },
      { polygon: { coordinates: [right] }, vertexHeightsM: [4, 4, 4, 4, 4] },
    ]);
    expect(walls.length).toBe(6);
  });
});

describe('opening fractions', () => {
  it('pulls a window back onto the wall instead of dropping it', () => {
    const opening = clampOpening({ kind: 'window', centerAlong: 0.05, width: 0.5, sill: 0.9, height: 0.3 });
    expect(opening).toEqual({ kind: 'window', centerAlong: 0.25, width: 0.5, sill: 0.7, height: 0.3 });
  });

  it('puts a door on the ground', () => {
    const opening = clampOpening({ kind: 'door', centerAlong: 0.5, width: 0.1, sill: 0.4, height: 0.5 });
    expect(opening?.sill).toBe(0);
    expect(opening?.kind).toBe('door');
  });
});

describe('applyGuess', () => {
  const walls: FacadeWall[] = [
    {
      id: 'S-1',
      start: [24, 58],
      end: [24.001, 58],
      lengthM: 60,
      heightM: 4,
      facingDeg: 180,
      openings: [],
      accuracy: 'approximate',
    },
  ];

  it('keeps colours and a low-confidence note when the photo reading is thin', () => {
    const appearance = applyGuess(
      walls,
      { summaryEt: 'Hele sein.', confidence: 0.2, wallColor: '#aabbcc', roofColor: 'blue', eaveOverhangM: 4 },
      1,
    );
    expect(appearance.wallColor).toBe('#aabbcc');
    expect(appearance.roofColor).toBe('#6a6e72');
    expect(appearance.eaveOverhangM).toBe(1.2);
    expect(appearance.confidence).toBe(0.2);
    expect(appearance.note).toContain('ligikaudsed');
    expect(appearance.walls[0]?.openings).toEqual([]);
  });

  it('attaches openings only to a known wall id', () => {
    const appearance = applyGuess(
      walls,
      {
        confidence: 0.8,
        walls: [
          {
            id: 'NOPE',
            openings: [{ kind: 'window', centerAlong: 0.5, width: 0.1, sill: 0.3, height: 0.2 }],
          },
          { id: 'S-1', openings: [{ kind: 'window', centerAlong: 0.4, width: 0.1, sill: 0.3, height: 0.2 }] },
        ],
      },
      2,
    );
    expect(appearance.walls[0]?.openings).toHaveLength(1);
    expect(appearance.note).toContain('esialgne hinnang');
  });
});

import { describe, expect, it } from 'vitest';
import { toWgs84 } from '@roofit/roof-geometry';
import { frameForBbox, toPixel } from '../../src/providers/imagery/orthophoto';
import { shelterFromOrthophoto } from '../../src/facade/shelter';
import type { FacadeWall } from '../../src/facade/types';

const a = { x: 650000, y: 6470000 };
const b = { x: 650010, y: 6470000 };
const wall: FacadeWall = {
  id: 'S-1',
  start: toWgs84(a) as [number, number],
  end: toWgs84(b) as [number, number],
  lengthM: 10,
  heightM: 4,
  facingDeg: 180,
  openings: [],
  accuracy: 'approximate',
};

const metres = [
  { x: 650003, y: 6470000 },
  { x: 650007, y: 6470000 },
  { x: 650007, y: 6469997 },
  { x: 650003, y: 6469997 },
];

describe('shelterFromOrthophoto', () => {
  const frame = frameForBbox(
    { minX: 649990, minY: 6469990, maxX: 650020, maxY: 6470010 },
    { maxPx: 2000, minMPerPx: 0.05 },
  );
  const pixels = metres.map((p) => toPixel(frame, p));
  const x = Math.min(...pixels.map((p) => p.px));
  const y = Math.min(...pixels.map((p) => p.py));
  const mark = {
    wallId: 'S-1',
    x,
    y,
    w: Math.max(...pixels.map((p) => p.px)) - x,
    h: Math.max(...pixels.map((p) => p.py)) - y,
    heightM: 2.5,
  };

  it('reads width and depth within 5% and skips a box already on a facet', () => {
    const shelter = shelterFromOrthophoto(mark, frame, [wall], [], 2.5);
    expect(shelter).not.toBeNull();
    expect(Math.abs(shelter!.depthM - 3)).toBeLessThanOrEqual(3 * 0.05);
    expect(Math.abs(shelter!.width - 0.4)).toBeLessThanOrEqual(0.4 * 0.05);
    expect(Math.abs(shelter!.centerAlong - 0.5)).toBeLessThanOrEqual(0.05);
    expect(shelter!.heightM).toBe(2.5);

    const covered = shelterFromOrthophoto(
      mark,
      frame,
      [wall],
      [
        [
          { x: 650000, y: 6469995 },
          { x: 650010, y: 6469995 },
          { x: 650010, y: 6470002 },
          { x: 650000, y: 6470002 },
        ],
      ],
      2.5,
    );
    expect(covered).toBeNull();
  });
});

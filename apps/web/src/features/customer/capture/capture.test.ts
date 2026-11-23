import type { Position } from '@roofit/contracts';
import { describe, expect, it } from 'vitest';
import { analyseGrey } from './quality';
import { guessSide, matchesSpot } from './side';
import { captureSpots, headingOff, standOffM } from './spots';
import { angleDiff, bearingDeg, compassOf, planFrame, wallsOf } from './walls';

// 20 m (east–west) × 10 m box around Pilliroo, counter-clockwise like GeoJSON outer rings
const frame0 = planFrame([24.572, 58.365]);
const box = (w: number, h: number, extra: Position[] = []) => ({
  coordinates: [
    [
      frame0.toLonLat({ x: -w / 2, y: -h / 2 }),
      frame0.toLonLat({ x: w / 2, y: -h / 2 }),
      frame0.toLonLat({ x: w / 2, y: h / 2 }),
      ...extra,
      frame0.toLonLat({ x: -w / 2, y: h / 2 }),
      frame0.toLonLat({ x: -w / 2, y: -h / 2 }),
    ],
  ],
});

// Pilliroo tn 11 footprint (fixture): an L with a small notch
const pilliroo = {
  coordinates: [
    [
      [24.57221643246, 58.36547589484],
      [24.57213111319, 58.36551461655],
      [24.5719880002, 58.36542457252],
      [24.57216758894, 58.36534062441],
      [24.57238348199, 58.36547209311],
      [24.57231902685, 58.36550138349],
      [24.57227881457, 58.36547678242],
      [24.57224387292, 58.36549265188],
      [24.57221643246, 58.36547589484],
    ] as Position[],
  ],
};

describe('walls', () => {
  it('bearings and compass', () => {
    expect(bearingDeg(0, 1)).toBe(0);
    expect(bearingDeg(1, 0)).toBe(90);
    expect(bearingDeg(0, -1)).toBe(180);
    expect(bearingDeg(-1, 0)).toBe(270);
    expect(angleDiff(350, 10)).toBe(20);
    expect(compassOf(152)).toBe('SE');
  });

  it('a box has four walls facing out, the south one first, then clockwise', () => {
    const { walls } = wallsOf(box(20, 10));
    expect(walls.map((w) => w.id)).toEqual(['W1', 'W2', 'W3', 'W4']);
    expect(walls.map((w) => Math.round(w.facingDeg))).toEqual([180, 270, 0, 90]);
    expect(walls.map((w) => Math.round(w.lengthM))).toEqual([20, 10, 20, 10]);
    // the line is the same wall in WGS84
    const [a, b] = walls[0]!.line;
    expect(a[1]).toBeCloseTo(b[1]!, 7);
  });

  it('merges a short jog and a collinear vertex into their neighbours', () => {
    const jog = box(20, 10, [
      frame0.toLonLat({ x: 4, y: 5 }),
      frame0.toLonLat({ x: 4, y: 5.6 }),
      frame0.toLonLat({ x: 3.4, y: 5.6 }),
    ]);
    expect(wallsOf(jog).walls).toHaveLength(4);
    const collinear = box(20, 10, [frame0.toLonLat({ x: 0, y: 5 })]);
    expect(wallsOf(collinear).walls).toHaveLength(4);
  });

  it('Pilliroo: the notch stays (its sides are longer than a jog)', () => {
    const { walls } = wallsOf(pilliroo);
    expect(walls.length).toBeGreaterThanOrEqual(6);
    expect(walls.every((w) => w.lengthM > 1.2)).toBe(true);
    expect(angleDiff(walls[0]!.facingDeg, 180)).toBeLessThan(45);
  });
});

describe('capture spots', () => {
  it('stand-off grows with the wall and is clamped', () => {
    expect(standOffM(2)).toBe(4);
    expect(standOffM(20)).toBeCloseTo(18.0, 0);
    expect(standOffM(80)).toBe(25);
  });

  it('a box: four walls, four corners, one eave, in walking order', () => {
    const { walls, frame } = wallsOf(box(20, 10));
    const spots = captureSpots(walls, frame);
    expect(spots.map((s) => s.kind).sort()).toEqual([
      'corner',
      'corner',
      'corner',
      'corner',
      'eave',
      'wall',
      'wall',
      'wall',
      'wall',
    ]);
    expect(spots.map((s) => s.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const south = spots.find((s) => s.id === 'W1')!;
    expect(south.position.y).toBeLessThan(-5); // outside, south of the house
    expect(south.headingDeg).toBeCloseTo(0, 6); // looking north at the wall
    // the eave close-up follows its wall's straight shot (W1 or W3, the long ones)
    const eave = spots.find((s) => s.kind === 'eave')!;
    const wallShot = spots.find((s) => s.id === eave.wallIds[0])!;
    expect(eave.order).toBe(wallShot.order + 1);
    // a corner looks back at the corner, between its walls
    const corner = spots.find((s) => s.kind === 'corner')!;
    expect(corner.wallIds).toHaveLength(2);
    expect(angleDiff(corner.headingDeg, (corner.facingDeg + 180) % 360)).toBeCloseTo(0, 6);
  });

  it('respects the photo budget', () => {
    const { walls, frame } = wallsOf(pilliroo);
    expect(captureSpots(walls, frame, 10).length).toBeLessThanOrEqual(10);
    expect(captureSpots(walls, frame, 3)).toHaveLength(3);
    expect(captureSpots(walls, frame, 0)).toEqual([]);
  });

  it('heading hint: + means turn right', () => {
    const { walls, frame } = wallsOf(box(20, 10));
    const south = captureSpots(walls, frame).find((s) => s.id === 'W1')!;
    expect(headingOff(south, 350)).toBeCloseTo(10, 6);
    expect(headingOff(south, 20)).toBeCloseTo(-20, 6);
  });
});

describe('side from the device', () => {
  const { walls, frame } = wallsOf(box(20, 10));
  const spots = captureSpots(walls, frame);
  const south = spots.find((s) => s.id === 'W1')!;

  it('no compass → no guess', () => {
    expect(guessSide(walls, frame, { position: south.lonLat, accuracyM: 5 })).toBeNull();
  });

  it('at the south spot looking north → the south wall', () => {
    const g = guessSide(walls, frame, { position: south.lonLat, accuracyM: 5, headingDeg: 2 })!;
    expect(g.wallIds).toEqual(['W1']);
    expect(matchesSpot(g, south)).toBe(true);
  });

  it('heading alone (bad GPS) still picks the wall it faces', () => {
    const g = guessSide(walls, frame, { position: south.lonLat, accuracyM: 60, headingDeg: 268 })!;
    expect(g.wallIds).toEqual(['W4']); // looking west → the east wall
    expect(matchesSpot(g, south)).toBe(false);
  });

  it('at a corner spot looking at the corner → both walls', () => {
    const corner = spots.find((s) => s.kind === 'corner')!;
    const g = guessSide(walls, frame, {
      position: corner.lonLat,
      accuracyM: 3,
      headingDeg: corner.headingDeg,
    })!;
    expect(g.wallIds.sort()).toEqual([...corner.wallIds].sort());
  });

  it('standing inside the footprint (wrong place) with good GPS → not the wall behind', () => {
    const g = guessSide(walls, frame, {
      position: frame.toLonLat({ x: 0, y: 8 }),
      accuracyM: 2,
      headingDeg: 0,
    });
    expect(g?.wallIds ?? []).not.toContain('W1');
  });
});

describe('photo quality', () => {
  const flat = (v: number, w = 64, h = 48) => ({
    width: w,
    height: h,
    data: new Uint8ClampedArray(w * h).fill(v),
  });
  const checker = (w = 64, h = 48) => {
    const data = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = (x + y) % 2 ? 200 : 60;
    return { width: w, height: h, data };
  };
  const big = { width: 4000, height: 3000 };

  it('a flat grey image is blurry', () => {
    expect(analyseGrey(flat(128), big).warnings).toEqual(['blurry']);
  });
  it('a dark image', () => {
    expect(analyseGrey(flat(20), big).warnings).toContain('dark');
  });
  it('an overexposed image', () => {
    expect(analyseGrey(flat(255), big).warnings).toContain('overexposed');
  });
  it('a sharp, well-lit, large photo has no warnings', () => {
    expect(analyseGrey(checker(), big).warnings).toEqual([]);
  });
  it('a small original', () => {
    expect(analyseGrey(checker(), { width: 800, height: 600 }).warnings).toEqual(['low_resolution']);
  });
});

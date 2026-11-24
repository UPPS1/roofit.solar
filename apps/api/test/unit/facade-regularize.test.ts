// Facade priors (regularize) and the ground at each wall from ALS ground points (CC-15).
import { describe, expect, it } from 'vitest';
import { toLocal } from '@roofit/roof-geometry';
import { groundAtWall, liftWall, withGround } from '../../src/facade/ground';
import { scoreFacade } from '../../src/facade/score';
import { regularizeFacade } from '../../src/facade/regularize';
import type { FacadeAppearance, FacadeOpening, FacadeWall } from '../../src/facade/types';

const wall = (id: string, heightM: number, openings: FacadeOpening[]): FacadeWall => ({
  id,
  start: [25.5465, 58.0943],
  end: [25.5467, 58.0943],
  lengthM: 12,
  heightM,
  facingDeg: 180,
  openings,
  accuracy: 'approximate',
});
const open = (kind: 'window' | 'door', sillM: number, headM: number, h: number): FacadeOpening => ({
  kind,
  centerAlong: 0.5,
  width: 0.1,
  sill: sillM / h,
  height: (headM - sillM) / h,
});
const facade = (walls: FacadeWall[]): FacadeAppearance => ({
  summary: '',
  confidence: 0.5,
  note: '',
  wallColor: '#ffffff',
  roofColor: '#333333',
  eaveOverhangM: 0.5,
  eaves: [],
  shelters: [],
  photoCount: 1,
  walls,
});
const metres = (w: FacadeWall, i: number) => {
  const o = w.openings[i]!;
  return { sill: o.sill * w.heightM, head: (o.sill + o.height) * w.heightM };
};

describe('facade priors (regularize)', () => {
  it('puts the heads of one storey on one line across walls, and window sills too', () => {
    const south = wall('S-1', 4.8, [open('window', 3.2, 4.45, 4.8), open('door', 2.4, 4.6, 4.8)]);
    const north = wall('N-2', 5.2, [open('window', 3.4, 4.5, 5.2), open('window', 3.3, 4.55, 5.2)]);
    const out = regularizeFacade(facade([south, north]));
    const heads = out.walls.flatMap((w) => w.openings.map((_, i) => metres(w, i).head));
    // one line: 4.45 4.5 4.55 4.6 → median 4.525
    for (const h of heads) expect(h).toBeCloseTo(4.525, 3);
    const sills = [
      metres(out.walls[0]!, 0).sill,
      metres(out.walls[1]!, 0).sill,
      metres(out.walls[1]!, 1).sill,
    ];
    for (const s of sills) expect(s).toBeCloseTo(3.3, 3);
    // a door keeps its bottom
    expect(metres(out.walls[0]!, 1).sill).toBeCloseTo(2.4, 3);
  });

  it('keeps separate storeys apart and leaves a lone opening and gable windows alone', () => {
    const w = wall('W-1', 8, [
      open('window', 3.3, 4.5, 8),
      open('window', 3.3, 4.55, 8),
      open('window', 6.1, 7.3, 8),
      { kind: 'window', centerAlong: 0.5, width: 0.1, sill: 0.8, height: 0.1, gable: true },
    ]);
    const out = regularizeFacade(facade([w]));
    expect(metres(out.walls[0]!, 2)).toEqual(metres(w, 2));
    expect(out.walls[0]!.openings[3]).toEqual(w.openings[3]);
    expect(metres(out.walls[0]!, 0).head).toBeCloseTo(4.525, 3);
  });
});

describe('ground at each wall from ALS ground points (CC-15)', () => {
  const w = wall('S-1', 4.8, []);
  const a = toLocal(w.start);
  const b = toLocal(w.end);
  // a strip south of the wall (facing 180°) sloping 0.4 m down along it, and points on the other side
  const pts = Array.from({ length: 40 }, (_, i) => {
    const t = 0.15 + (0.7 * i) / 39;
    return { x: a.x + (b.x - a.x) * t, y: a.y - 2, z: 1.6 - 0.4 * t };
  });
  const inside = Array.from({ length: 40 }, (_, i) => ({ x: a.x + i * 0.2, y: a.y + 2, z: 9 }));

  it('is the median of the points outside the wall, not those behind it', () => {
    expect(groundAtWall(w, [...pts, ...inside])).toBeCloseTo(1.4, 1);
  });

  it('needs enough points and never goes below the model zero', () => {
    expect(groundAtWall(w, pts.slice(0, 3))).toBeNull();
    const sunk = withGround(
      facade([w]),
      pts.map((p) => ({ ...p, z: -1 })),
    );
    expect(sunk.walls[0]!.groundM).toBe(0);
    expect(withGround(facade([w]), []).walls[0]!.groundM).toBeUndefined();
  });
});

describe('openings on a sloping plot (liftWall) and the facade benchmark (scoreFacade)', () => {
  it('fits a reading from the ground in front into the visible part of the wall', () => {
    // wall 5 m from the model zero, ground 1 m up: a window read 2–3 m up the visible 4 m
    const read = wall('S-1', 5, [
      { kind: 'window', centerAlong: 0.5, width: 0.1, sill: 2 / 5, height: 1 / 5 },
    ]);
    const lifted = liftWall(read, 1);
    expect(lifted.groundM).toBe(1);
    const o = lifted.openings[0]!;
    expect(o.sill * 5).toBeCloseTo(1 + 2 * 0.8, 3);
    expect((o.sill + o.height) * 5).toBeCloseTo(1 + 3 * 0.8, 3);
  });

  it('scores a reading against the truth in metres: recall, precision and errors', () => {
    const truth = facade([
      wall('S-1', 5, [open('window', 1, 2, 5), { ...open('door', 0, 2.1, 5), centerAlong: 0.1 }]),
    ]);
    const reading = facade([
      wall('S-1', 5, [
        { ...open('window', 1.2, 2.2, 5), centerAlong: 0.55 },
        { ...open('window', 1, 2, 5), centerAlong: 0.9 },
      ]),
    ]);
    const s = scoreFacade(reading, truth);
    expect([s.truth, s.read, s.matched]).toEqual([2, 2, 1]); // the door is far from anything read
    expect(s.recall).toBe(0.5);
    expect(s.precision).toBe(0.5);
    expect(s.centreM).toBeCloseTo(0.6, 3);
    expect(s.sillM).toBeCloseTo(0.2, 3);
    expect(s.headM).toBeCloseTo(0.2, 3);
  });
});

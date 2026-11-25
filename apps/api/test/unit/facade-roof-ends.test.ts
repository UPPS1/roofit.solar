// CC-16: the eave overhang from where the roof ends past a wall's corners in a photo.
import { describe, expect, it } from 'vitest';
import { applyGuess, cornerWalls } from '../../src/facade/apply';
import { medianOverhang, rectifyWall, roofEndMetres } from '../../src/facade/rectify';
import type { FacadeWall } from '../../src/facade/types';
import { edgeKeyOf } from '../../src/facade/walls';

const image = { widthPx: 1200, heightPx: 600 };
// the wall from x 100 to 1100 px, ground at y 500, eave at y 100
const quad = {
  groundLeft: { x: 100, y: 500 },
  groundRight: { x: 1100, y: 500 },
  eaveRight: { x: 1100, y: 100 },
  eaveLeft: { x: 100, y: 100 },
};

// a 10 × 8 m house at 58° N: corners south-west, south-east, north-east, north-west
const LON = 1 / (111_320 * Math.cos((58 * Math.PI) / 180));
const LAT = 1 / 111_320;
const at = (east: number, north: number): [number, number] => [25 + east * LON, 58 + north * LAT];
const SW = at(0, 0);
const SE = at(10, 0);
const NE = at(10, 8);
const NW = at(0, 8);
const wall = (
  id: string,
  start: [number, number],
  end: [number, number],
  lengthM: number,
  facingDeg: number,
): FacadeWall => ({
  id,
  start,
  end,
  lengthM,
  heightM: 3,
  facingDeg,
  openings: [],
  accuracy: 'approximate',
});
const walls = [
  wall('S-1', SE, SW, 10, 180),
  wall('N-2', NW, NE, 10, 0),
  wall('E-3', NE, SE, 8, 90),
  wall('W-4', SW, NW, 8, 270),
];

describe('roof ends past the corners', () => {
  it('maps a roof end beside a corner onto the wall plane, at eave height only', () => {
    const r = rectifyWall({
      quad,
      lengthM: 10,
      heightM: 3,
      openings: [],
      image,
      roofLeft: { x: 0, y: 105 }, // 100 px = 0.1 of the wall past the left corner
      roofRight: { x: 1150, y: 95 },
    });
    expect(r!.roofEnds.left).toBeCloseTo(0.1, 3);
    expect(r!.roofEnds.right).toBeCloseTo(0.05, 3);
    const low = rectifyWall({
      quad,
      lengthM: 10,
      heightM: 3,
      openings: [],
      image,
      roofLeft: { x: 0, y: 480 },
    });
    expect(low!.roofEnds.left).toBeNull(); // at the ground: not the roof
    const inside = rectifyWall({
      quad,
      lengthM: 10,
      heightM: 3,
      openings: [],
      image,
      roofLeft: { x: 150, y: 100 },
    });
    expect(inside!.roofEnds.left).toBeNull(); // on the wall
  });

  it('the LOD2 edge is the wall plus both overhangs (Loode tn 3: 11.2 m outline, 8.94 m walls)', () => {
    // 1.13 m each side of an 8.94 m wall: 0.126 of the wall
    const share = 1.13 / 8.94;
    const m = roofEndMetres(11.2, { left: share, right: share });
    expect(m.left).toBeCloseTo(1.13, 1);
    expect(m.right).toBeCloseTo(1.13, 1);
    // one side seen: the other is taken to be like it
    expect(roofEndMetres(11.2, { left: share, right: null }).left).toBeCloseTo(1.13, 1);
    expect(roofEndMetres(11.2, { left: null, right: null })).toEqual({ left: null, right: null });
    expect(medianOverhang([0.5, 0.6, 2])).toBe(0.6);
  });

  it('finds the walls round the corners as seen from outside', () => {
    // facing the south wall from the south, west is on the left
    expect(cornerWalls(walls[0]!, walls)).toEqual({ left: walls[3], right: walls[2] });
    // facing the east wall from the east, south is on the left
    expect(cornerWalls(walls[2]!, walls)).toEqual({ left: walls[0], right: walls[1] });
  });

  it('a gable photo gives the eaves round its corners their overhang; it wins over the soffit guess', () => {
    const appearance = applyGuess(
      walls,
      {
        eaveOverhangM: 0.3,
        photos: [
          {
            index: 0,
            walls: [
              {
                id: 'S-1',
                groundLeft: [100, 500],
                groundRight: [1100, 500],
                eaveRight: [1100, 100],
                eaveLeft: [100, 100],
                roofLeft: [20, 100],
                roofRight: [1180, 100],
              },
            ],
          },
        ],
      },
      1,
      { imageSizes: [image] },
    );
    const of = (w: FacadeWall) => appearance.eaves?.find((e) => e.edgeKey === edgeKeyOf(w.start, w.end));
    // 0.08 of the wall each side of a 10 m edge: wall 10 / 1.16 = 8.62 m, overhangs 0.69 m
    expect(of(walls[3]!)?.overhangM).toBeCloseTo(0.69, 2);
    expect(of(walls[2]!)?.overhangM).toBeCloseTo(0.69, 2);
    expect(of(walls[0]!)).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';
import { applyGuess } from '../../src/facade/apply';
import { isUsableQuad, mergeOverhangs, mergeReadings, rectifyWall } from '../../src/facade/rectify';
import type { FacadeWall } from '../../src/facade/types';

const image = { widthPx: 1200, heightPx: 600 };
const quad = {
  groundLeft: { x: 100, y: 500 },
  groundRight: { x: 1100, y: 500 },
  eaveRight: { x: 1100, y: 100 },
  eaveLeft: { x: 100, y: 100 },
};

// 10 m × 4 m wall. Window from 2 m to 3.2 m along, and 1 m to 2.2 m up.
const windowBox = { kind: 'window' as const, x: 300, y: 280, w: 120, h: 120 };

describe('rectifyWall', () => {
  it('reads a frontal window as fractions of the wall', () => {
    const rectified = rectifyWall({
      quad,
      lengthM: 10,
      heightM: 4,
      openings: [windowBox],
      image,
    });
    const opening = rectified?.openings[0];
    expect(opening?.centerAlong).toBeCloseTo(0.26, 2);
    expect(opening?.width).toBeCloseTo(0.12, 2);
    expect(opening?.sill).toBeCloseTo(0.25, 2);
    expect(opening?.height).toBeCloseTo(0.3, 2);
  });

  it('keeps a known opening within 5% of the wall after a 1% corner shift', () => {
    const shifted = {
      groundLeft: { x: 108, y: 504 },
      groundRight: { x: 1108, y: 496 },
      eaveRight: { x: 1092, y: 104 },
      eaveLeft: { x: 92, y: 96 },
    };
    const rectified = rectifyWall({
      quad: shifted,
      lengthM: 10,
      heightM: 4,
      openings: [windowBox],
      image,
    });
    expect(rectified).not.toBeNull();
    const opening = rectified!.openings[0]!;
    expect(Math.abs(opening.centerAlong - 0.26)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(opening.width - 0.12)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(opening.sill - 0.25)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(opening.height - 0.3)).toBeLessThanOrEqual(0.05);
  });

  it('rejects a folded quadrilateral', () => {
    const folded = {
      groundLeft: { x: 100, y: 500 },
      groundRight: { x: 1100, y: 500 },
      eaveRight: { x: 100, y: 100 },
      eaveLeft: { x: 1100, y: 100 },
    };
    expect(isUsableQuad(folded)).toBe(false);
    expect(rectifyWall({ quad: folded, lengthM: 10, heightM: 4, openings: [windowBox], image })).toBeNull();
  });
});

describe('mergeReadings', () => {
  const opening = { kind: 'window' as const, centerAlong: 0.4, width: 0.1, sill: 0.3, height: 0.2 };

  it('marks one photo measured and a 6% disagreement approximate', () => {
    expect(mergeReadings([[opening]])?.accuracy).toBe('measured');
    const other = { ...opening, centerAlong: 0.47 };
    expect(mergeReadings([[opening], [other]])?.accuracy).toBe('approximate');
  });

  it('drops an overhang spread wider than 5 cm', () => {
    expect(mergeOverhangs([0.4, 0.43])).toBe(0.42);
    expect(mergeOverhangs([0.3, 0.4])).toBeNull();
  });
});

describe('applyGuess pixels', () => {
  const walls: FacadeWall[] = [
    {
      id: 'S-1',
      start: [24, 58],
      end: [24.001, 58],
      lengthM: 10,
      heightM: 4,
      facingDeg: 180,
      openings: [],
      accuracy: 'approximate',
    },
  ];

  it('uses the rectified quad and leaves a fraction-only wall approximate', () => {
    const measured = applyGuess(
      walls,
      {
        confidence: 0.8,
        photos: [
          {
            index: 0,
            walls: [
              {
                id: 'S-1',
                ...{
                  groundLeft: [100, 500],
                  groundRight: [1100, 500],
                  eaveRight: [1100, 100],
                  eaveLeft: [100, 100],
                },
                openings: [windowBox],
              },
            ],
          },
        ],
      },
      1,
      { imageSizes: [image] },
    );
    expect(measured.walls[0]?.accuracy).toBe('measured');
    expect(measured.walls[0]?.openings).toHaveLength(1);
    expect(measured.note).toContain('Mõõdetud seinu: 1');

    const rough = applyGuess(
      walls,
      {
        confidence: 0.8,
        walls: [
          { id: 'S-1', openings: [{ kind: 'window', centerAlong: 0.4, width: 0.1, sill: 0.3, height: 0.2 }] },
        ],
      },
      1,
    );
    expect(rough.walls[0]?.accuracy).toBe('approximate');
    expect(rough.note).toContain('esialgne hinnang');
  });
});

describe('a wall seen at an angle (oblique crops, A5)', () => {
  it('an image-aligned window box on a slanted wall stays on the wall', () => {
    // a 12 m × 3 m wall running diagonally up to the right in the image, as on an oblique aerial crop
    const slanted = {
      groundLeft: { x: 270, y: 675 },
      groundRight: { x: 662, y: 588 },
      eaveRight: { x: 668, y: 512 },
      eaveLeft: { x: 262, y: 636 },
    };
    // a door at the left end: its box's corners reach past the wall's foot and top, its centre does not
    const out = rectifyWall({
      quad: slanted,
      lengthM: 12,
      heightM: 3,
      openings: [{ kind: 'door', x: 315, y: 607, w: 57, h: 43 }],
      image: { widthPx: 803, heightPx: 773 },
      minAreaPx: 1_500,
    });
    expect(out?.openings).toHaveLength(1);
    const door = out!.openings[0]!;
    expect(door.kind).toBe('door');
    expect(door.centerAlong).toBeGreaterThan(0.2);
    expect(door.centerAlong).toBeLessThan(0.4);
    expect(door.sill).toBe(0);
  });
});

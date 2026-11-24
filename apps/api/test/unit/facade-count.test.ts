// Roadmap A5: the AI's window and door count per wall — reading its answer.
import { describe, expect, it } from 'vitest';
import { parseCounts } from '../../src/facade/count';
import type { FacadeWall } from '../../src/facade/types';

const wall = (id: string): FacadeWall => ({
  id,
  start: [24.5, 58.3],
  end: [24.5001, 58.3],
  lengthM: 10,
  heightM: 3,
  facingDeg: 180,
  openings: [],
  accuracy: 'approximate',
});
const walls = [wall('S-1'), wall('N-2'), wall('E-3')];

describe('AI window count (A5)', () => {
  it('one row per wall in the house order; an unseen or missing wall counts nothing', () => {
    const text =
      'Here you go:\n```json\n{"walls":[{"id":"N-2","seen":true,"windows":3.4,"doors":1,"confidence":0.8,"photo":2},' +
      '{"id":"S-1","seen":false,"windows":5,"doors":0},{"id":"X-9","seen":true,"windows":1}]}\n```';
    expect(parseCounts(text, walls)).toEqual([
      { id: 'S-1', seen: false, windows: 0, doors: 0, confidence: 0, photo: null },
      { id: 'N-2', seen: true, windows: 3, doors: 1, confidence: 0.8, photo: 2 },
      { id: 'E-3', seen: false, windows: 0, doors: 0, confidence: 0, photo: null },
    ]);
  });

  it('nonsense counts become 0, confidence stays in 0–1, no JSON is an error', () => {
    const [s] = parseCounts(
      '{"walls":[{"id":"S-1","seen":true,"windows":-2,"doors":"x","confidence":7}]}',
      walls,
    );
    expect(s).toMatchObject({ windows: 0, doors: 0, confidence: 1 });
    expect(() => parseCounts('no idea', walls)).toThrow(/no JSON/);
  });
});

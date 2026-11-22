import { describe, expect, it } from 'vitest';
import { knownAppearance, knownPhotos, uniqueHousePhotos } from '../../src/showcase/known-building';

describe('known building appearance', () => {
  it('returns the saved facade only for that building', () => {
    expect(knownAppearance('ehr-000000000')).toBeNull();
    expect(knownAppearance(null)).toBeNull();
    const saved = knownAppearance('ehr-120667867');
    expect(saved?.wallColor).toBe('#7a9670');
    expect(saved?.roofColor).toBe('#c9573a');
    expect(saved?.shelters.some((shelter) => shelter.wallId === 'NE-3')).toBe(true);
    expect(saved?.walls.find((wall) => wall.id === 'NE-6')?.openings).toHaveLength(1);
    expect(knownPhotos('ehr-120667867')).toHaveLength(7);
    expect(knownPhotos('ehr-000000000')).toHaveLength(0);
  });

  it('keeps one copy when the same photo was stored twice', () => {
    const older = new Date('2026-11-22T05:14:18.434Z');
    const newer = new Date('2026-11-22T05:56:56.579Z');
    const rows = uniqueHousePhotos([
      { id: 'old', widthPx: 10, heightPx: 10, sizeBytes: 100, createdAt: older },
      { id: 'other', widthPx: 20, heightPx: 10, sizeBytes: 100, createdAt: older },
      { id: 'new', widthPx: 10, heightPx: 10, sizeBytes: 100, createdAt: newer },
    ]);
    expect(rows.map((row) => row.id)).toEqual(['other', 'new']);
  });
});

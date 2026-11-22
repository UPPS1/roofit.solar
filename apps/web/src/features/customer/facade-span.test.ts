import { describe, expect, it } from 'vitest';
import { fractionAlong, placeOnSpan } from './facade-span';

describe('facade span', () => {
  it('returns null off the segment and a fraction on it', () => {
    expect(fractionAlong({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 4, y: 0 })).toBeCloseTo(0.4);
    expect(fractionAlong({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 4, y: 2 })).toBeNull();
    expect(fractionAlong({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 12, y: 0 })).toBeNull();
  });

  it('keeps a porch on the same part of the full gable', () => {
    const placed = placeOnSpan(0.38, 1, 0.66, 0.28);
    expect(placed.centerAlong).toBeCloseTo(0.7892);
    expect(placed.width).toBeCloseTo(0.1736);
  });
});

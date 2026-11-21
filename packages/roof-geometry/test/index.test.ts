import { describe, expect, it } from 'vitest';
import { polygonAreaM2 } from '../src/index';

describe('polygonAreaM2', () => {
  it('returns the area of a 10 × 8 m rectangle', () => {
    expect(
      polygonAreaM2([
        [0, 0],
        [10, 0],
        [10, 8],
        [0, 8],
      ]),
    ).toBe(80);
  });
});

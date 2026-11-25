// Covers (carport, boat shelter) stand on posts along their free edges.
import { describe, expect, it } from 'vitest';
import { coverPosts, isCoverFacet, type XY } from './cover-posts';

describe('coverPosts', () => {
  it('tells covers (C1, C2, …) from roof facets', () => {
    expect(isCoverFacet('C1')).toBe(true);
    expect(isCoverFacet('C12')).toBe(true);
    expect(isCoverFacet('F1')).toBe(false);
    expect(isCoverFacet('CC1')).toBe(false);
  });

  it('puts posts on the free corners and every 3 m, none along the house wall', () => {
    // a 6 × 4 m carport against the house wall along y = 0
    const ring: XY[] = [
      [0, 0],
      [6, 0],
      [6, -4],
      [0, -4],
    ];
    const house: [XY, XY][] = [
      [
        [-5, 0],
        [11, 0],
      ],
    ];
    const posts = coverPosts(ring, house);
    expect(posts.every(([, y]) => y < -0.79)).toBe(true);
    expect(posts).toContainEqual([6, -4]);
    expect(posts).toContainEqual([0, -4]);
    expect(posts).toContainEqual([3, -4]);
    // the two side edges get a post half way out too
    expect(posts.length).toBe(5);
  });
});

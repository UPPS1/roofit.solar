// Roadmap A2: finding the house on a wide crop when the ground corners put it far off.
import { describe, expect, it } from 'vitest';
import type { CameraPose } from '../src/oblique-pose';
import { visibleRoofSegments } from '../src/oblique-refine';
import { roofSamples, searchHouse, shiftPose, vegetationShare, type RgbImage } from '../src/oblique-search';
import type { Vec3 } from '../src/types';

// straight down from 500 m, 1000 px focal: 10 m on the roof ≈ 20 px
const pose: CameraPose = {
  focalPx: 1000,
  cx: 200,
  cy: 200,
  rotation: [1, 0, 0, 0, -1, 0, 0, 0, -1],
  center: { x: 0, y: 0, z: 500 },
};
// a 12 × 8 m gable roof around the origin, ridge east–west
const rings: Vec3[][] = [
  [
    { x: -6, y: 0, z: 7 },
    { x: 6, y: 0, z: 7 },
    { x: 6, y: 4, z: 4 },
    { x: -6, y: 4, z: 4 },
  ],
  [
    { x: -6, y: -4, z: 4 },
    { x: 6, y: -4, z: 4 },
    { x: 6, y: 0, z: 7 },
    { x: -6, y: 0, z: 7 },
  ],
];
const view = { originX: 0, originY: 0, scale: 1 };

/** A lawn with a little texture and a dark-grey roof drawn where `at` puts it. */
function photo(at: CameraPose, size = 400): RgbImage {
  const data = new Uint8Array(size * size * 3);
  for (let i = 0; i < size * size; i++) {
    const n = (i * 2654435761) % 23;
    data[i * 3] = 70 + n;
    data[i * 3 + 1] = 120 + n;
    data[i * 3 + 2] = 60 + n;
  }
  const north = roofSamples([rings[0]!], at, view, 1);
  const south = roofSamples([rings[1]!], at, view, 1);
  for (const [samples, shade] of [
    [north, 70],
    [south, 110],
  ] as const)
    for (const s of samples) {
      const i = (Math.round(s.y) * size + Math.round(s.x)) * 3;
      data[i] = data[i + 1] = data[i + 2] = shade;
    }
  return { width: size, height: size, data };
}

describe('house search on a wide crop (A2)', () => {
  it('a roof drawn where the pose says is not vegetation; next to it, it is', () => {
    const img = photo(pose);
    const samples = roofSamples(rings, pose, view);
    expect(samples.length).toBeGreaterThan(20);
    expect(vegetationShare(img, samples)).toBeLessThan(0.1);
    expect(vegetationShare(img, samples, { x: 80, y: 0 })).toBeGreaterThan(0.9);
  });

  it('finds the roof 60 px right and 40 px up of where the corners put it', () => {
    const img = photo(shiftPose(pose, 60, -40));
    const segments = visibleRoofSegments(rings, pose);
    const r = searchHouse(pose, rings, segments, img, view);
    expect(r.greenBefore).toBeGreaterThan(0.9);
    expect(r.found).toBe(true);
    expect(r.greenAfter).toBeLessThan(0.1);
    expect(Math.abs(r.dx - 60)).toBeLessThanOrEqual(3);
    expect(Math.abs(r.dy + 40)).toBeLessThanOrEqual(3);
  });

  it('two identical roofs are a tie: not found, the runner-up is as close as the best', () => {
    const one = photo(shiftPose(pose, 60, -40));
    const two = photo(shiftPose(pose, -90, 70));
    // both roofs on one lawn: take the roof pixels of the second image into the first
    for (let i = 0; i < one.data.length; i += 3)
      if (two.data[i] === two.data[i + 1] && two.data[i + 1] === two.data[i + 2]) {
        one.data[i] = two.data[i]!;
        one.data[i + 1] = two.data[i + 1]!;
        one.data[i + 2] = two.data[i + 2]!;
      }
    const r = searchHouse(pose, rings, visibleRoofSegments(rings, pose), one, view);
    expect(r.edgeRunnerUp - r.edgeAfter).toBeLessThan(0.3);
    expect(r.found).toBe(false);
  });

  it('a lawn without a roof is not found', () => {
    const img = photo(shiftPose(pose, 1000, 1000)); // roof drawn off the image
    const r = searchHouse(pose, rings, visibleRoofSegments(rings, pose), img, view);
    expect(r.found).toBe(false);
  });
});

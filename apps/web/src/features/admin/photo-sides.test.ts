import type { RoofPhoto, RoofPhotoCapture } from '@roofit/contracts';
import { describe, expect, it } from 'vitest';
import { cameraOf, compassOf, hasCaptureInfo, photoSides, sideOf } from './photo-sides';

const wallA = {
  type: 'LineString' as const,
  coordinates: [
    [24.5721, 58.3654],
    [24.5724, 58.3655],
  ],
};
const wallB = {
  type: 'LineString' as const,
  coordinates: [
    [24.5724, 58.3655],
    [24.5725, 58.3658],
  ],
};

let next = 0;
const photo = (capture?: RoofPhotoCapture | null): RoofPhoto => ({
  id: `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`,
  createdAt: '2026-11-23T10:00:00Z',
  expiresAt: '2028-11-23T10:00:00Z',
  widthPx: 1568,
  heightPx: 1176,
  sizeBytes: 1,
  ...(capture !== undefined ? { capture } : {}),
});

describe('photo sides (FE-11.3)', () => {
  it('compass of the facing direction, with wraparound', () => {
    expect(compassOf(0)).toBe('N');
    expect(compassOf(359)).toBe('N');
    expect(compassOf(152)).toBe('SE');
    expect(compassOf(158)).toBe('S');
    expect(compassOf(-90)).toBe('W');
  });

  it('the side of one photo', () => {
    expect(sideOf(undefined)).toBe('unknown');
    expect(sideOf(null)).toBe('unknown');
    expect(sideOf({ kind: 'attic', facingDeg: 180 })).toBe('attic');
    expect(sideOf({ kind: 'roof' })).toBe('roof');
    expect(sideOf({ kind: 'roof', facingDeg: 270 })).toBe('W');
    expect(sideOf({ kind: 'wall' })).toBe('other');
    expect(sideOf({ kind: 'eave', facingDeg: 10 })).toBe('N');
  });

  it('groups clockwise from north, numbers photos in list order, keeps each wall once', () => {
    const photos = [
      photo({ kind: 'wall', facingDeg: 180, walls: [wallA] }),
      photo(),
      photo({ kind: 'corner', facingDeg: 45, walls: [wallB, wallA] }),
      photo({ kind: 'wall', facingDeg: 178, walls: [wallA] }),
      photo({ kind: 'attic' }),
    ];
    const sides = photoSides(photos);
    expect(sides.map((s) => s.key)).toEqual(['NE', 'S', 'attic', 'unknown']);
    expect(sides.find((s) => s.key === 'S')!.photos.map((p) => p.n)).toEqual([1, 4]);
    // wall A belongs to the first side that showed it (south); the corner adds only wall B
    expect(sides.find((s) => s.key === 'S')!.walls).toEqual([wallA]);
    expect(sides.find((s) => s.key === 'NE')!.walls).toEqual([wallB]);
    expect(hasCaptureInfo(photos)).toBe(true);
    expect(hasCaptureInfo([photo(), photo(null)])).toBe(false);
  });

  it('the camera only when the phone knew where it was', () => {
    expect(
      cameraOf({ kind: 'wall', camera: { position: [24.57, 58.36], accuracyM: 8, headingDeg: 2 } }),
    ).toEqual({ position: [24.57, 58.36], headingDeg: 2 });
    expect(cameraOf({ kind: 'wall', camera: { position: [24.57, 58.36], accuracyM: 45 } })).toBeNull();
    expect(cameraOf({ kind: 'wall', camera: { headingDeg: 2 } })).toBeNull();
    expect(cameraOf(null)).toBeNull();
  });
});

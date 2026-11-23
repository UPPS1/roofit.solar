// Roadmap A2: camera pose from Fotoladu's ground corners, on the saved Pilliroo 11 list.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { projectPoint, viewOf } from '@roofit/roof-geometry';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import type { FacetLike } from '../../src/facade/walls';
import {
  cameraKey,
  cornerPose,
  focalsByCamera,
  originOf,
  overlayPng,
  poseForCrop,
  roofRings,
} from '../../src/oblique/pose';
import { parseFotoladuList, photoGeometry, usablePhotos } from '../../src/providers/oblique';

const require = createRequire(import.meta.url);
const measurement = JSON.parse(
  readFileSync(require.resolve('@roofit/contracts/fixtures/measurements/pilliroo-11.json'), 'utf8'),
) as { facets: FacetLike[] };
const photos = parseFotoladuList(
  readFileSync(new URL('../../test-data/oblique/pilliroo-11.html', import.meta.url)).toString('latin1'),
);
const origin = originOf(measurement.facets);

describe('oblique camera pose from the ground corners (A2)', () => {
  it('roof rings in the house frame: open rings, heights above ground, around the origin', () => {
    const rings = roofRings(measurement.facets, origin);
    expect(rings).toHaveLength(measurement.facets.length);
    for (const ring of rings) {
      expect(ring.length).toBeGreaterThanOrEqual(3);
      for (const p of ring) {
        expect(Math.abs(p.x)).toBeLessThan(30);
        expect(Math.abs(p.y)).toBeLessThan(30);
        expect(p.z).toBeGreaterThan(2);
        expect(p.z).toBeLessThan(10);
      }
    }
  });

  it('every usable Pilliroo photo gives a camera about as high as Fotoladu says it flew, looking the same way', () => {
    const usable = usablePhotos(photos);
    expect(usable.length).toBeGreaterThan(10);
    for (const { photo, geometry } of usable) {
      const pose = cornerPose(photo.groundCorners!, photo.widthPx, photo.heightPx, origin)!;
      expect(pose, photo.id).not.toBeNull();
      // Fotoladu's flight height vs the camera height from the corners: within 25 %
      expect(pose.center.z / photo.flightAltitudeM, photo.id).toBeGreaterThan(0.75);
      expect(pose.center.z / photo.flightAltitudeM, photo.id).toBeLessThan(1.25);
      const view = viewOf(pose);
      const d = Math.abs(((view.azimuthDeg - geometry.viewAzimuthDeg + 540) % 360) - 180);
      // A1's view direction is from the frame's near edge to its far edge, not the optical axis
      expect(d, photo.id).toBeLessThan(15);
      expect(view.offNadirDeg, photo.id).toBeGreaterThan(20);
      expect(view.offNadirDeg, photo.id).toBeLessThan(70);
      // on the ground it agrees with the homography of A1
      const house = projectPoint(pose, { x: 0, y: 0, z: 0 })!;
      const a1 = photoGeometry({ ...photo, groundCorners: photo.groundCorners! })!.toImage([
        24.5722, 58.36545,
      ])!;
      expect(Math.hypot(house.x - a1.x, house.y - a1.y), photo.id).toBeLessThan(80);
    }
  });

  it('one focal length per camera: the median of its frames', () => {
    const focals = focalsByCamera(photos);
    // Pilliroo's list: the a7r3 K1 and K2 cameras and the older ones without a direction
    expect(focals.size).toBeGreaterThanOrEqual(2);
    const k2 = focals.get('a7r3|7952x5304|k2')!;
    expect(k2).toBeGreaterThan(15_000);
    expect(k2).toBeLessThan(25_000);
    const photo = photos.find((p) => cameraKey(p) === 'a7r3|7952x5304|k2' && p.groundCorners)!;
    const pose = cornerPose(photo.groundCorners!, photo.widthPx, photo.heightPx, origin, { focalPx: k2 })!;
    expect(pose.focalPx).toBe(k2);
    expect(pose.center.z / photo.flightAltitudeM).toBeGreaterThan(0.75);
    expect(pose.center.z / photo.flightAltitudeM).toBeLessThan(1.25);
  });

  it('a crop without edges keeps the corner pose; the overlay draws on the crop', async () => {
    const photo = usablePhotos(photos)[0]!.photo;
    const jpeg = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#777777' } })
      .jpeg()
      .toBuffer();
    const crop = { jpeg, box: { x: 1000, y: 1000, width: 300, height: 200 }, scale: 1 };
    const pose = (await poseForCrop({
      corners: photo.groundCorners!,
      widthPx: photo.widthPx,
      heightPx: photo.heightPx,
      facets: measurement.facets,
      crop,
    }))!;
    expect(pose.source).toBe('corners');
    expect(pose.origin).toEqual(origin);
    const png = await overlayPng({
      crop,
      facets: measurement.facets,
      corners: photo.groundCorners!,
      widthPx: photo.widthPx,
      heightPx: photo.heightPx,
      pose,
    });
    const meta = await sharp(png).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['png', 300, 200]);
  });
});

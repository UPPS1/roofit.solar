// CC-11 (A4.1): oblique rows → the contract, and the admin's pose correction, on the real Pilliroo 11
// measurement and one of its Fotoladu frames (no database).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { exteriorWalls, type EdgeLike, type FacetLike } from '../../src/facade/walls';
import {
  correctedPose,
  outlineOf,
  roofCorners,
  toObliqueList,
  toObliquePhoto,
  type ObliqueRow,
} from '../../src/modules/oblique/mapper';
import type { StoredCrop } from '../../src/oblique/find';
import { cornerPose, originOf, type StoredPose } from '../../src/oblique/pose';
import { houseBox, parseFotoladuList, usablePhotos } from '../../src/providers/oblique';
import { expectMatchesSchema } from '../helpers/contract';

const require = createRequire(import.meta.url);
const measurement = JSON.parse(
  readFileSync(require.resolve('@roofit/contracts/fixtures/measurements/pilliroo-11.json'), 'utf8'),
) as { facets: FacetLike[]; edges: EdgeLike[] };
const { facets } = measurement;
const walls = exteriorWalls(facets, measurement.edges);
const { photo, geometry } = usablePhotos(
  parseFotoladuList(
    readFileSync(new URL('../../test-data/oblique/pilliroo-11.html', import.meta.url)).toString('latin1'),
  ),
)[0]!;
const origin = originOf(facets);
const pose: StoredPose = {
  ...cornerPose(photo.groundCorners!, photo.widthPx, photo.heightPx, origin)!,
  origin,
  source: 'corners',
  edgeCostBefore: 4.6,
  edgeCostAfter: 4.1,
};
const points = facets.flatMap((f) => (f.polygon?.coordinates?.[0] ?? []) as [number, number][]);
const box = houseBox(photo, geometry, points, { heightM: 9 })!;
const crop: StoredCrop = { ...box, scale: 0.5, storageKey: 'x' };

const row = (over: Partial<ObliqueRow> = {}): ObliqueRow => ({
  id: '0b6f3e52-6a3c-4f0e-9a51-6c2d1e8f4a01',
  sourceId: photo.id,
  takenOn: photo.takenOn,
  direction: photo.direction,
  viewAzimuthDeg: geometry.viewAzimuthDeg,
  flightAltitudeM: photo.flightAltitudeM,
  walls: [
    {
      wallId: walls[0]!.id,
      facingDeg: walls[0]!.facingDeg,
      rank: 0,
      score: 0.8,
      viewAngleDeg: 12,
      foot: [],
      footPx: 100,
      warnings: [],
    },
  ],
  crop,
  pose,
  fetchedAt: new Date('2026-11-23T10:00:00Z'),
  ...over,
});

describe('oblique photos in the contract (CC-11)', () => {
  it('corners get ids in the roof’s vertex order, the same whatever the pose', () => {
    const { corners } = roofCorners(facets, origin);
    expect(corners.length).toBeGreaterThanOrEqual(6);
    expect(corners.map((c) => c.id).slice(0, 3)).toEqual(['v1', 'v2', 'v3']);
    expect(new Set(corners.map((c) => `${c.world.x},${c.world.y},${c.world.z}`)).size).toBe(corners.length);
    const a = outlineOf(pose, crop, facets).points.map((p) => p.id);
    const b = outlineOf({ ...pose, focalPx: pose.focalPx * 1.05 }, crop, facets).points.map((p) => p.id);
    expect(a).toEqual(b);
  });

  it('a photo and the list match the contract; walls carry their line and the photos best first', () => {
    const second = row({
      id: '0b6f3e52-6a3c-4f0e-9a51-6c2d1e8f4a02',
      sourceId: '1',
      crop: null,
      pose: null,
      walls: [
        {
          wallId: walls[0]!.id,
          facingDeg: walls[0]!.facingDeg,
          rank: 1,
          score: 0.5,
          viewAngleDeg: 30,
          foot: [],
          footPx: 50,
          warnings: ['OLDER_THAN_MODEL'],
        },
      ],
    });
    const list = toObliqueList([second, row()], facets, walls);
    expectMatchesSchema(list, 'ObliquePhotoList');
    expect(list.walls).toHaveLength(1);
    expect(list.walls[0]!.photoIds).toEqual([row().id, second.id]);
    expect(list.walls[0]!.line.coordinates).toEqual([walls[0]!.start, walls[0]!.end]);
    const dto = toObliquePhoto(row(), facets);
    expect(dto.crop).toEqual({
      widthPx: Math.round(box.width * 0.5),
      heightPx: Math.round(box.height * 0.5),
    });
    expect(dto.pose).toEqual({ source: 'corners', focalPx: Math.round(pose.focalPx), edgeDistancePx: 4.6 });
    expect(dto.credit).toBe(`Kaldaerofoto ${photo.takenOn}, Maa- ja Ruumiamet`);
    // a wall the measurement no longer has: its photos stay, the wall is left out
    expect(toObliqueList([row()], facets, []).walls).toEqual([]);
    expect(toObliqueList([], facets, walls).fetchedAt).toBeNull();
  });

  it('six clicks 14 px right and 9 px down: the corrected roof lands on them', () => {
    const before = outlineOf(pose, crop, facets);
    const clicks = before.points.slice(0, 6).map((p) => ({ pointId: p.id, x: p.x + 14, y: p.y + 9 }));
    const result = correctedPose(pose, crop, facets, clicks);
    if ('errors' in result) throw new Error(JSON.stringify(result.errors));
    expect(result.pose.source).toBe('admin');
    expect(result.pose.rmsPx).toBeLessThan(1.5);
    const after = outlineOf(result.pose, crop, facets);
    for (const c of clicks) {
      const p = after.points.find((q) => q.id === c.pointId)!;
      expect(Math.hypot(p.x - c.x, p.y - c.y)).toBeLessThan(2);
    }
    // a corner that was not clicked moved the same way
    const free = before.points[7] ?? before.points[before.points.length - 1]!;
    const moved = after.points.find((q) => q.id === free.id)!;
    expect(Math.hypot(moved.x - (free.x + 14), moved.y - (free.y + 9))).toBeLessThan(3);
    expectMatchesSchema(toObliquePhoto(row({ pose: result.pose }), facets), 'ObliquePhoto');
  });

  it('unknown or repeated corners are field errors', () => {
    const p = outlineOf(pose, crop, facets).points;
    const clicks = p.slice(0, 4).map((q) => ({ pointId: q.id, x: q.x, y: q.y }));
    expect(
      correctedPose(pose, crop, facets, [...clicks.slice(0, 3), { pointId: 'v999', x: 1, y: 1 }]),
    ).toEqual({
      errors: [{ field: 'points[3].pointId', message: 'Tundmatu katusenurk' }],
    });
    expect(correctedPose(pose, crop, facets, [clicks[0]!, ...clicks.slice(0, 3)])).toEqual({
      errors: [{ field: 'points', message: 'Iga katusenurk ainult üks kord' }],
    });
  });
});

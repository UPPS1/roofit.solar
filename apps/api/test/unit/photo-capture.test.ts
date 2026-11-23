// BE-10.1 (CC-10): capture info of customer photos: checking, notes for the agents, which photos the
// agent sees, and which facade walls a photo shows. No database.
import type { RoofPhotoCapture } from '@roofit/contracts';
import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../src/errors';
import { guideNote } from '../../src/facade/read';
import { exteriorWalls } from '../../src/facade/walls';
import {
  asCapture,
  describeCapture,
  matchWalls,
  parseCaptures,
  pickForAgent,
} from '../../src/modules/photos/capture';
import { toPhoto } from '../../src/modules/photos/mapper';

// a 14 m × 11 m box at 58° N: south wall from (24, 58) to (24.000238, 58)
const SW: [number, number] = [24, 58];
const SE: [number, number] = [24.000238, 58];
const NE: [number, number] = [24.000238, 58.0001];
const NW: [number, number] = [24, 58.0001];
const southWall = { type: 'LineString' as const, coordinates: [SW, SE] };

const front: RoofPhotoCapture = {
  kind: 'wall',
  spotId: 'W1',
  walls: [southWall],
  facingDeg: 180,
  sideSource: 'device',
  camera: { position: [24.000119, 57.99989], accuracyM: 5, headingDeg: 2, pitchDeg: 3 },
  qualityWarnings: ['dark'],
};

function fieldsOf(fn: () => unknown): string[] {
  try {
    fn();
  } catch (err) {
    if (err instanceof ValidationError) return err.errors.map((e) => e.field);
    throw err;
  }
  return [];
}

describe('parseCaptures', () => {
  it('no part or an empty one → no capture info', () => {
    expect(parseCaptures(undefined, 2)).toEqual([]);
    expect(parseCaptures('  ', 2)).toEqual([]);
  });

  it('keeps the contract fields, allows null, drops anything else', () => {
    const withExtra = { ...front, secret: 'x', camera: { ...front.camera, foo: 1 } };
    expect(parseCaptures(JSON.stringify([withExtra, null]), 2)).toEqual([front, null]);
    expect(parseCaptures(JSON.stringify([{ kind: 'attic' }]), 3)).toEqual([{ kind: 'attic' }]);
  });

  it('names the bad field', () => {
    expect(fieldsOf(() => parseCaptures('[{"kind":"window"}]', 1))).toEqual(['captures[0].kind']);
    expect(
      fieldsOf(() => parseCaptures(JSON.stringify([null, { kind: 'wall', facingDeg: 360 }]), 2)),
    ).toEqual(['captures[1].facingDeg']);
    expect(
      fieldsOf(() =>
        parseCaptures(JSON.stringify([{ kind: 'wall', camera: { position: [200, 58], headingDeg: -1 } }]), 1),
      ),
    ).toEqual(['captures[0].camera.position', 'captures[0].camera.headingDeg']);
    expect(
      fieldsOf(() => parseCaptures(JSON.stringify([{ kind: 'wall', walls: [{ type: 'Point' }] }]), 1)),
    ).toEqual(['captures[0].walls[0]']);
    expect(
      fieldsOf(() => parseCaptures(JSON.stringify([{ kind: 'wall', qualityWarnings: ['dark', 'dark'] }]), 1)),
    ).toEqual(['captures[0].qualityWarnings']);
  });

  it('bad JSON, not an array, or more entries than photos → `captures`', () => {
    expect(fieldsOf(() => parseCaptures('{', 1))).toEqual(['captures']);
    expect(fieldsOf(() => parseCaptures('{"kind":"wall"}', 1))).toEqual(['captures']);
    expect(fieldsOf(() => parseCaptures(JSON.stringify([front, front]), 1))).toEqual(['captures']);
  });
});

describe('notes for the agents', () => {
  it('says which side, how far and how it was decided, without coordinates', () => {
    const note = describeCapture(front)!;
    expect(note).toContain('south wall (faces 180°), straight on');
    expect(note).toMatch(/about 1[12] m from the wall/);
    expect(note).toContain('camera heading 2°');
    expect(note).toContain('the phone position and compass confirmed the wall');
    expect(note).toContain('flagged it as dark');
    expect(note).not.toMatch(/24\.|58\./); // no coordinates
  });

  it('a bad GPS fix gives no distance; other kinds read naturally', () => {
    const vague = { ...front, camera: { position: front.camera!.position!, accuracyM: 60 } };
    expect(describeCapture(vague)).not.toContain('from the wall');
    expect(describeCapture({ kind: 'corner', facingDeg: 135 })).toBe('south-east corner, two walls at once');
    expect(describeCapture({ kind: 'attic' })).toBe('the attic from inside (rafters, insulation)');
    expect(describeCapture(null)).toBeNull();
  });

  it('stored JSON back as a capture; old rows have none', () => {
    expect(asCapture(front)).toEqual(front);
    expect(asCapture(null)).toBeNull();
    expect(asCapture({ kind: 'nope' })).toBeNull();
  });

  it('the admin list returns it only when there is one', () => {
    const row = {
      id: '11111111-1111-4111-8111-111111111111',
      requestId: null,
      buildingId: null,
      storageKey: 'k',
      widthPx: 10,
      heightPx: 10,
      sizeBytes: 1,
      createdAt: new Date('2026-11-23T10:00:00Z'),
      expiresAt: new Date('2028-11-23T10:00:00Z'),
    };
    expect(toPhoto({ ...row, capture: front })).toMatchObject({ capture: front });
    expect(toPhoto({ ...row, capture: null })).not.toHaveProperty('capture');
  });
});

describe('which photos the agent sees', () => {
  const wall = (facingDeg: number, extra: Partial<RoofPhotoCapture> = {}): { capture: RoofPhotoCapture } => ({
    capture: { kind: 'wall', facingDeg, ...extra },
  });

  it('all of them when they fit', () => {
    expect(pickForAgent([wall(180), wall(180)], 4)).toEqual([0, 1]);
  });

  it('one per side first, newest first within a side, blurry last', () => {
    const rows = [
      wall(180), // 0 newest
      wall(180), // 1 same side
      wall(90, { qualityWarnings: ['blurry'] }), // 2 east, blurry
      wall(0), // 3 north
      { capture: { kind: 'eave', facingDeg: 270 } as RoofPhotoCapture }, // 4 west, eave
      wall(90), // 5 east, sharp
    ];
    expect(pickForAgent(rows, 4)).toEqual([0, 3, 4, 5]);
  });

  it('without capture info: the newest, as before', () => {
    const rows = Array.from({ length: 6 }, () => ({ capture: null }));
    expect(pickForAgent(rows, 4)).toEqual([0, 1, 2, 3]);
  });
});

describe('facade walls of a photo', () => {
  const walls = exteriorWalls([
    { polygon: { coordinates: [[SW, SE, NE, NW, SW]] }, vertexHeightsM: [3, 3, 3, 3, 3] },
  ]);
  const south = walls.find((w) => Math.abs(w.facingDeg - 180) < 10)!;

  it('the guide wall line finds the same facade wall', () => {
    expect(matchWalls(front, walls)).toEqual([south.id]);
  });

  it('a wall facing the other way or far away is not matched', () => {
    expect(matchWalls({ ...front, facingDeg: 0 }, walls)).toEqual([]);
    const far = {
      type: 'LineString' as const,
      coordinates: [
        [24, 58.001],
        [24.000238, 58.001],
      ] as [number, number][],
    };
    expect(matchWalls({ ...front, walls: [far] }, walls)).toEqual([]);
  });

  it('a gable wall split in two on the facade side is matched as both halves', () => {
    const mid: [number, number] = [24.000119, 58];
    const halves = [
      { id: 'S-1', start: SW, end: mid, facingDeg: 180 },
      { id: 'S-2', start: mid, end: SE, facingDeg: 180 },
      { id: 'N-1', start: NE, end: NW, facingDeg: 0 },
    ];
    expect(matchWalls(front, halves)).toEqual(['S-1', 'S-2']);
  });

  it('the prompt line says which wall and keeps the photo in charge', () => {
    const note = guideNote({ photoWalls: [[south.id], []], photoNotes: ['south wall', null] }, 0);
    expect(note).toContain(`shows wall ${south.id}`);
    expect(note).toContain('(south wall)');
    expect(guideNote({ photoWalls: [[south.id], []], photoNotes: ['south wall', null] }, 1)).toBe('');
    expect(guideNote({}, 0)).toBe('');
  });
});

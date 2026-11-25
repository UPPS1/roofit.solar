import type { Vec2 } from '@roofit/roof-geometry';
import type { PixelFrame } from '../providers/imagery/orthophoto';
import {
  MIN_OBLIQUE_QUAD_AREA_PX,
  medianOverhang,
  mergeOverhangs,
  mergeReadings,
  rectifyWall,
  roofEndMetres,
  type ImageSize,
  type PixelBox,
  type Px,
  type WallQuad,
} from './rectify';
import { shelterFromOrthophoto, type ShelterMark } from './shelter';
import type {
  FacadeAppearance,
  FacadeEave,
  FacadeImageKind,
  FacadeOpening,
  FacadeShelter,
  FacadeWall,
} from './types';
import { clampOpening, edgeKeyOf, eaveMetres, wallColor } from './walls';

export type FacadeGuess = {
  summaryEt?: unknown;
  confidence?: unknown;
  wallColor?: unknown;
  roofColor?: unknown;
  eaveOverhangM?: unknown;
  walls?: unknown;
  photos?: unknown;
  shelters?: unknown;
  porch?: unknown;
  porches?: unknown;
};

export type ApplyContext = {
  imageSizes: ImageSize[];
  orthophoto?: { frame: PixelFrame; facetRings: Vec2[][] };
  /** A3: per image, `customer` (default) or `oblique`. */
  imageKinds?: (FacadeImageKind | undefined)[];
  /**
   * A3: per image, wall corners already known from the camera pose (oblique crops), by wall id. With
   * `trustKnown` they replace what the model marked; otherwise they only stand in when it marked none.
   */
  knownQuads?: (Readonly<Record<string, WallQuad>> | null | undefined)[];
  trustKnown?: (boolean | undefined)[];
};

/** A missing colour means that surface was not in the photos, so the 3D keeps its own. */
function optionalColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || value.trim() === '') return '';
  return wallColor(value, fallback);
}

const noteFor = (confidence: number, measured: number, total: number): string => {
  const count = `Mõõdetud seinu: ${measured} / ${total}.`;
  if (measured > 0) {
    return `Avad ja räästas on mõõdetud seal, kus seina nurgad fotol paistsid. Mujal on hinnang ligikaudne. ${count}`;
  }
  return confidence < 0.45
    ? `Fotod on osalised või viltused, seega värv ja avade asukoht on ligikaudsed. Katuse mõõdud ja paneelid jäid LOD2 järgi. ${count}`
    : `Värv, räästas ja avad on fotode esialgne hinnang. Katuse pindala ja paneelid jäid LOD2 järgi. ${count}`;
};

function asPoint(value: unknown): Px | null {
  if (Array.isArray(value) && typeof value[0] === 'number' && typeof value[1] === 'number') {
    return { x: value[0], y: value[1] };
  }
  if (value && typeof value === 'object') {
    const x = (value as { x?: unknown }).x;
    const y = (value as { y?: unknown }).y;
    if (typeof x === 'number' && typeof y === 'number') return { x, y };
  }
  return null;
}

function asBox(value: unknown, kind?: unknown): PixelBox | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as { x?: unknown; y?: unknown; w?: unknown; h?: unknown; box?: unknown; kind?: unknown };
  const box = Array.isArray(row.box) ? row.box : null;
  const x = typeof row.x === 'number' ? row.x : typeof box?.[0] === 'number' ? box[0] : null;
  const y = typeof row.y === 'number' ? row.y : typeof box?.[1] === 'number' ? box[1] : null;
  const w = typeof row.w === 'number' ? row.w : typeof box?.[2] === 'number' ? box[2] : null;
  const h = typeof row.h === 'number' ? row.h : typeof box?.[3] === 'number' ? box[3] : null;
  if (x === null || y === null || w === null || h === null) return null;
  const k = kind ?? row.kind;
  return { x, y, w, h, ...(k === 'door' || k === 'window' ? { kind: k } : {}) };
}

function asQuad(row: object): WallQuad | null {
  const groundLeft = asPoint((row as { groundLeft?: unknown }).groundLeft);
  const groundRight = asPoint((row as { groundRight?: unknown }).groundRight);
  const eaveRight = asPoint((row as { eaveRight?: unknown }).eaveRight);
  const eaveLeft = asPoint((row as { eaveLeft?: unknown }).eaveLeft);
  if (!groundLeft || !groundRight || !eaveRight || !eaveLeft) return null;
  return { groundLeft, groundRight, eaveRight, eaveLeft };
}

function asOuter(value: unknown): [Px, Px] | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const a = asPoint(value[0]);
  const b = asPoint(value[1]);
  return a && b ? [a, b] : null;
}

type WallMark = {
  id: string;
  quad: WallQuad | null;
  openings: PixelBox[];
  fractions: FacadeOpening[];
  eaveOuter: [Px, Px] | null;
  roofLeft: Px | null;
  roofRight: Px | null;
  shelter: PixelBox | null;
  open: boolean;
};

function wallMark(row: unknown): WallMark | null {
  if (!row || typeof row !== 'object') return null;
  const id = (row as { id?: unknown }).id;
  if (typeof id !== 'string') return null;
  const openings = (row as { openings?: unknown }).openings;
  const pixels: PixelBox[] = [];
  const fractions: FacadeOpening[] = [];
  if (Array.isArray(openings)) {
    for (const opening of openings.slice(0, 8)) {
      if (!opening || typeof opening !== 'object') continue;
      const box = asBox(opening);
      if (
        box &&
        (box.w > 1 || box.h > 1) &&
        (typeof (opening as { x?: unknown }).x === 'number' ||
          Array.isArray((opening as { box?: unknown }).box))
      ) {
        pixels.push(box);
        continue;
      }
      const clamped = clampOpening(opening as Parameters<typeof clampOpening>[0]);
      if (clamped)
        fractions.push({
          ...clamped,
          ...((opening as { gable?: unknown }).gable === true ? { gable: true } : {}),
        });
    }
  }
  return {
    id,
    quad: asQuad(row),
    openings: pixels,
    fractions,
    eaveOuter: asOuter((row as { eaveOuter?: unknown }).eaveOuter),
    roofLeft: asPoint((row as { roofLeft?: unknown }).roofLeft),
    roofRight: asPoint((row as { roofRight?: unknown }).roofRight),
    shelter: asBox((row as { shelter?: unknown }).shelter),
    open: (row as { open?: unknown }).open === true,
  };
}

function photoMarks(guess: FacadeGuess): { index: number; walls: WallMark[] }[] {
  const photos = Array.isArray(guess.photos) ? guess.photos : [];
  const parsed = photos.flatMap((photo, i) => {
    if (!photo || typeof photo !== 'object') return [];
    const index = (photo as { index?: unknown }).index;
    const walls = Array.isArray((photo as { walls?: unknown }).walls)
      ? ((photo as { walls: unknown[] }).walls.map(wallMark).filter((w) => w !== null) as WallMark[])
      : [];
    return [{ index: typeof index === 'number' ? index : i, walls }];
  });
  if (parsed.length > 0) return parsed;
  const walls = Array.isArray(guess.walls)
    ? (guess.walls.map(wallMark).filter((w) => w !== null) as WallMark[])
    : [];
  return walls.some((w) => w.quad) ? [{ index: 0, walls }] : [];
}

function shelterMarks(value: unknown): ShelterMark[] {
  if (!Array.isArray(value)) return [];
  const marks: ShelterMark[] = [];
  for (const row of value.slice(0, 6)) {
    const box = asBox(row);
    const wallId = row && typeof row === 'object' ? (row as { wallId?: unknown }).wallId : undefined;
    if (!box || typeof wallId !== 'string') continue;
    const heightM = row && typeof row === 'object' ? (row as { heightM?: unknown }).heightM : undefined;
    marks.push({ wallId, ...box, ...(typeof heightM === 'number' ? { heightM } : {}) });
  }
  return marks;
}

/**
 * The walls round the left and right corner of `wall`, as seen from outside facing it. `facingDeg` is the
 * outward normal (0 = north, clockwise); the viewer looks the other way, so their left is to the
 * outward normal's right.
 */
export function cornerWalls(
  wall: FacadeWall,
  walls: readonly FacadeWall[],
): { left: FacadeWall | null; right: FacadeWall | null } {
  const rad = (wall.facingDeg * Math.PI) / 180;
  const out = { east: Math.sin(rad), north: Math.cos(rad) };
  const leftDir = { east: out.north, north: -out.east };
  const cos = Math.cos((wall.start[1] * Math.PI) / 180);
  const along = (p: readonly number[]) => p[0]! * cos * leftDir.east + p[1]! * leftDir.north;
  const [leftEnd, rightEnd] =
    along(wall.start) >= along(wall.end) ? [wall.start, wall.end] : [wall.end, wall.start];
  const same = (a: readonly number[], b: readonly number[]) =>
    Math.abs(a[0]! - b[0]!) < 2e-7 && Math.abs(a[1]! - b[1]!) < 2e-7;
  const at = (p: readonly number[]) =>
    walls.find(
      (w) =>
        w.id !== wall.id &&
        (same(w.start, p) || same(w.end, p)) &&
        Math.abs(((w.facingDeg - wall.facingDeg + 540) % 360) - 180) > 30,
    ) ?? null;
  return { left: at(leftEnd), right: at(rightEnd) };
}

/** Turns the model JSON into wall fractions. Pixel corners replace a fraction guess when they rectify. */
export function applyGuess(
  walls: FacadeWall[],
  guess: FacadeGuess,
  photoCount: number,
  ctx: ApplyContext = { imageSizes: [] },
): FacadeAppearance {
  const decorated: FacadeWall[] = walls.map((w) => ({
    ...w,
    openings: [] as FacadeOpening[],
    accuracy: 'approximate',
  }));
  const index = new Map(decorated.map((w) => [w.id, w]));
  const fractionWalls = Array.isArray(guess.walls) ? guess.walls : [];

  for (const row of fractionWalls) {
    const mark = wallMark(row);
    if (!mark) continue;
    const wall = index.get(mark.id);
    if (!wall) continue;
    wall.openings = mark.fractions;
    if (mark.open) wall.open = true;
  }

  const readings = new Map<string, FacadeOpening[][]>();
  const overhangs = new Map<string, number[]>();
  // CC-16: roof ends past a wall's corners, by the edge of the wall round that corner
  const roofEnds = new Map<string, number[]>();
  const shelterTops = new Map<string, number>();

  for (const photo of photoMarks(guess)) {
    const image = ctx.imageSizes[photo.index];
    if (!image) continue;
    for (const mark of photo.walls) {
      const wall = index.get(mark.id);
      if (!wall) continue;
      if (mark.open) wall.open = true;
      const known = ctx.knownQuads?.[photo.index]?.[mark.id] ?? null;
      const quad = known && ctx.trustKnown?.[photo.index] ? known : (mark.quad ?? known);
      if (!quad) {
        if (mark.fractions.length > 0 && wall.openings.length === 0) wall.openings = mark.fractions;
        continue;
      }
      const rectified = rectifyWall({
        quad,
        ...(ctx.imageKinds?.[photo.index] === 'oblique' ? { minAreaPx: MIN_OBLIQUE_QUAD_AREA_PX } : {}),
        lengthM: wall.lengthM,
        heightM: wall.heightM,
        openings: mark.openings,
        image,
        eaveOuter: mark.eaveOuter,
        shelter: mark.shelter,
        roofLeft: mark.roofLeft,
        roofRight: mark.roofRight,
      });
      if (!rectified) {
        if (mark.fractions.length > 0 && wall.openings.length === 0) wall.openings = mark.fractions;
        continue;
      }
      for (const opening of mark.fractions) {
        if (opening.gable) wall.openings.push(opening);
      }
      if (rectified.openings.length === 0 && mark.fractions.length > 0) {
        if (wall.openings.length === 0) wall.openings = mark.fractions;
      } else {
        const list = readings.get(wall.id) ?? [];
        list.push(rectified.openings);
        readings.set(wall.id, list);
      }
      const kind = ctx.imageKinds?.[photo.index] ?? 'customer';
      if (!(wall.sources ?? []).includes(kind)) wall.sources = [...(wall.sources ?? []), kind];
      if (rectified.overhangM !== null) {
        const key = edgeKeyOf(wall.start, wall.end);
        const values = overhangs.get(key) ?? [];
        values.push(rectified.overhangM);
        overhangs.set(key, values);
      }
      const ends = roofEndMetres(wall.lengthM, rectified.roofEnds);
      const round = cornerWalls(wall, decorated);
      for (const side of ['left', 'right'] as const) {
        const metres = ends[side];
        const other = round[side];
        if (metres === null || !other) continue;
        const key = edgeKeyOf(other.start, other.end);
        roofEnds.set(key, [...(roofEnds.get(key) ?? []), metres]);
      }
      if (rectified.shelterTopM !== null) shelterTops.set(wall.id, rectified.shelterTopM);
    }
  }

  for (const [id, groups] of readings) {
    const merged = mergeReadings(groups);
    const wall = index.get(id);
    if (!merged || !wall) continue;
    const gables = wall.openings.filter((opening) => opening.gable);
    wall.openings = [...merged.openings, ...gables];
    wall.accuracy = merged.accuracy;
  }

  // roof ends past the corners measure the overhang straight on; the soffit's edge is the fallback
  const eaves: FacadeEave[] = [];
  for (const [edgeKey, values] of roofEnds) {
    const overhangM = medianOverhang(values);
    if (overhangM !== null) eaves.push({ edgeKey, overhangM: eaveMetres(overhangM) });
  }
  for (const [edgeKey, values] of overhangs) {
    if (roofEnds.has(edgeKey)) continue;
    const overhangM = mergeOverhangs(values);
    if (overhangM !== null && overhangM > 0) eaves.push({ edgeKey, overhangM });
  }

  const shelters: FacadeShelter[] = [];
  const porchRows = [
    ...(Array.isArray(guess.porches) ? guess.porches : []),
    ...(guess.porch && typeof guess.porch === 'object' ? [guess.porch] : []),
  ];
  for (const row of porchRows) {
    if (!row || typeof row !== 'object') continue;
    const wallId = (row as { wallId?: unknown }).wallId;
    const wall = typeof wallId === 'string' ? index.get(wallId) : undefined;
    if (!wall) continue;
    const num = (key: string) => {
      const value = (row as Record<string, unknown>)[key];
      return typeof value === 'number' && Number.isFinite(value) ? value : null;
    };
    const width = num('width');
    const depthM = num('depthM');
    const heightM = num('heightM');
    const centerAlong = num('centerAlong');
    if (width === null || depthM === null || heightM === null || centerAlong === null) continue;
    if (width < 0.15 || width > 0.98 || depthM < 0.6 || depthM > 4) continue;
    if (heightM < 1.5 || heightM > wall.heightM) continue;
    shelters.push({
      wallId: wall.id,
      edgeKey: edgeKeyOf(wall.start, wall.end),
      centerAlong: Math.min(1 - width / 2, Math.max(width / 2, centerAlong)),
      width: Math.round(width * 1000) / 1000,
      depthM: Math.round(depthM * 100) / 100,
      heightM: Math.round(heightM * 100) / 100,
    });
  }
  if (ctx.orthophoto) {
    for (const mark of shelterMarks(guess.shelters)) {
      if (shelters.some((shelter) => shelter.wallId === mark.wallId)) continue;
      const placed = shelterFromOrthophoto(
        mark,
        ctx.orthophoto.frame,
        decorated,
        ctx.orthophoto.facetRings,
        shelterTops.get(mark.wallId),
      );
      if (placed) shelters.push(placed);
    }
  }

  const confidence =
    Math.round(
      Math.min(1, Math.max(0, typeof guess.confidence === 'number' ? guess.confidence : 0.3)) * 100,
    ) / 100;
  const summary =
    typeof guess.summaryEt === 'string' && guess.summaryEt.trim().length > 0
      ? guess.summaryEt.trim().slice(0, 400)
      : 'Fassaadi esialgne hinnang fotode järgi.';
  const measured = decorated.filter((w) => w.accuracy === 'measured').length;

  return {
    summary,
    confidence,
    note: noteFor(confidence, measured, decorated.length),
    wallColor: optionalColor(guess.wallColor, '#dedbd2'),
    roofColor: optionalColor(guess.roofColor, '#6a6e72'),
    eaveOverhangM: eaveMetres(guess.eaveOverhangM),
    eaves,
    shelters,
    photoCount,
    walls: decorated,
  };
}

// CC-10 (BE-10.1): the capture info a photo comes with from the customer's photo guide: what it shows,
// which wall(s), from where and which way the phone looked. Checked here (422 with the field), stored
// with the photo, and turned into a short English note for the AI agents. The camera position is
// personal data: it never leaves the API, the note only says which wall and roughly from how far.
import type { RoofPhotoCapture } from '@roofit/contracts';
import { ValidationError, type FieldError } from '../../errors';

const KINDS = new Set(['wall', 'corner', 'eave', 'roof', 'attic', 'other']);
const SOURCES = new Set(['guide', 'device', 'customer']);
const WARNINGS = new Set(['blurry', 'dark', 'overexposed', 'low_resolution']);
const MAX_SPOT_ID = 40;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isDegrees = (v: unknown): v is number => isNumber(v) && v >= 0 && v < 360;
const isPosition = (v: unknown): v is [number, number] =>
  Array.isArray(v) &&
  v.length === 2 &&
  isNumber(v[0]) &&
  isNumber(v[1]) &&
  Math.abs(v[0]) <= 180 &&
  Math.abs(v[1]) <= 90;

/** One entry: the capture as the contract describes it, or null; problems go to `errors`. */
function checkOne(raw: unknown, at: string, errors: FieldError[]): RoofPhotoCapture | null {
  if (raw === null) return null;
  if (!isObject(raw)) {
    errors.push({ field: at, message: 'must be an object or null' });
    return null;
  }
  const before = errors.length;
  const bad = (field: string, message: string) => errors.push({ field: `${at}.${field}`, message });
  if (typeof raw.kind !== 'string' || !KINDS.has(raw.kind)) bad('kind', 'unknown photo kind');
  if (raw.spotId !== undefined && (typeof raw.spotId !== 'string' || raw.spotId.length > MAX_SPOT_ID))
    bad('spotId', `at most ${MAX_SPOT_ID} characters`);
  if (raw.facingDeg !== undefined && !isDegrees(raw.facingDeg)) bad('facingDeg', 'degrees, 0 to under 360');
  if (raw.sideSource !== undefined && (typeof raw.sideSource !== 'string' || !SOURCES.has(raw.sideSource)))
    bad('sideSource', 'unknown source');
  if (raw.walls !== undefined) {
    if (!Array.isArray(raw.walls) || raw.walls.length > 2) bad('walls', 'at most two walls');
    else
      raw.walls.forEach((w, i) => {
        const ok =
          isObject(w) &&
          w.type === 'LineString' &&
          Array.isArray(w.coordinates) &&
          w.coordinates.length >= 2 &&
          w.coordinates.every(isPosition);
        if (!ok) bad(`walls[${i}]`, 'a GeoJSON LineString of [lon, lat]');
      });
  }
  if (raw.camera !== undefined) {
    const c = raw.camera;
    if (!isObject(c)) bad('camera', 'must be an object');
    else {
      if (c.position !== undefined && !isPosition(c.position)) bad('camera.position', '[lon, lat]');
      if (c.accuracyM !== undefined && !(isNumber(c.accuracyM) && c.accuracyM >= 0))
        bad('camera.accuracyM', 'metres, at least 0');
      if (c.headingDeg !== undefined && !isDegrees(c.headingDeg))
        bad('camera.headingDeg', 'degrees, 0 to under 360');
      if (c.pitchDeg !== undefined && !(isNumber(c.pitchDeg) && c.pitchDeg >= -90 && c.pitchDeg <= 90))
        bad('camera.pitchDeg', 'degrees, -90 to 90');
    }
  }
  if (raw.qualityWarnings !== undefined) {
    const q = raw.qualityWarnings;
    const ok =
      Array.isArray(q) &&
      q.length <= 4 &&
      new Set(q).size === q.length &&
      q.every((w) => typeof w === 'string' && WARNINGS.has(w));
    if (!ok) bad('qualityWarnings', 'unknown or repeated warning');
  }
  if (errors.length > before) return null;
  // keep only the contract's fields: nothing else is stored
  const c = raw.camera as Record<string, unknown> | undefined;
  const camera = c
    ? {
        ...(c.position !== undefined ? { position: c.position as [number, number] } : {}),
        ...(c.accuracyM !== undefined ? { accuracyM: c.accuracyM as number } : {}),
        ...(c.headingDeg !== undefined ? { headingDeg: c.headingDeg as number } : {}),
        ...(c.pitchDeg !== undefined ? { pitchDeg: c.pitchDeg as number } : {}),
      }
    : undefined;
  return {
    kind: raw.kind as RoofPhotoCapture['kind'],
    ...(raw.spotId !== undefined ? { spotId: raw.spotId as string } : {}),
    ...(raw.walls !== undefined ? { walls: raw.walls as RoofPhotoCapture['walls'] } : {}),
    ...(raw.facingDeg !== undefined ? { facingDeg: raw.facingDeg as number } : {}),
    ...(raw.sideSource !== undefined ? { sideSource: raw.sideSource as RoofPhotoCapture['sideSource'] } : {}),
    ...(camera ? { camera } : {}),
    ...(raw.qualityWarnings !== undefined
      ? { qualityWarnings: raw.qualityWarnings as RoofPhotoCapture['qualityWarnings'] }
      : {}),
  };
}

/**
 * The `captures` part of a photo upload (one JSON array, same order as `photos`). Missing → no
 * capture info. Throws a ValidationError naming the field.
 */
export function parseCaptures(raw: string | undefined, photoCount: number): (RoofPhotoCapture | null)[] {
  if (raw === undefined || raw.trim() === '') return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ValidationError([{ field: 'captures', message: 'not valid JSON' }]);
  }
  if (!Array.isArray(parsed) || parsed.length > 10 || parsed.length > photoCount)
    throw new ValidationError([{ field: 'captures', message: 'an array with at most one entry per photo' }]);
  const errors: FieldError[] = [];
  const out = parsed.map((c, i) => checkOne(c, `captures[${i}]`, errors));
  if (errors.length > 0) throw new ValidationError(errors);
  return out;
}

/** A stored JSON value back as a capture (rows written before CC-10 have none). */
export function asCapture(value: unknown): RoofPhotoCapture | null {
  if (!isObject(value) || typeof value.kind !== 'string' || !KINDS.has(value.kind)) return null;
  return value as RoofPhotoCapture;
}

// ---------- geometry (WGS84 → local metres, enough for one house) ----------

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const compassName = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]!;

const angleDiff = (a: number, b: number) => {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
};

function local(origin: [number, number]) {
  const mLon = 111_320 * Math.cos((origin[1] * Math.PI) / 180);
  return (p: number[]) => ({ x: ((p[0] ?? 0) - origin[0]) * mLon, y: ((p[1] ?? 0) - origin[1]) * 111_320 });
}

/** Distance in metres from a point to a segment, all [lon, lat]. */
function distanceToSegment(p: number[], a: number[], b: number[]): number {
  const toXY = local([a[0] ?? 0, a[1] ?? 0]);
  const P = toXY(p);
  const A = toXY(a);
  const B = toXY(b);
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.y - A.y) * dy) / len2));
  return Math.hypot(P.x - (A.x + t * dx), P.y - (A.y + t * dy));
}

// ---------- notes for the agents ----------

const SOURCE_NOTE: Record<string, string> = {
  guide: 'taken from the spot the guide suggested',
  device: 'the phone position and compass confirmed the wall',
  customer: 'the customer chose the wall',
};

/**
 * One line about a photo for an AI agent, e.g. "south-east wall (faces 152°), straight on, about 12 m
 * from the wall, the phone position and compass confirmed the wall". No coordinates.
 */
export function describeCapture(c: RoofPhotoCapture | null): string | null {
  if (!c) return null;
  const facing = c.facingDeg !== undefined ? `${compassName(c.facingDeg)}` : null;
  const parts: string[] = [];
  switch (c.kind) {
    case 'wall':
      parts.push(
        facing ? `${facing} wall (faces ${Math.round(c.facingDeg!)}°), straight on` : 'a wall, straight on',
      );
      break;
    case 'corner':
      parts.push(facing ? `${facing} corner, two walls at once` : 'a corner, two walls at once');
      break;
    case 'eave':
      parts.push(facing ? `eave and gutter of the ${facing} wall, close up` : 'an eave and gutter, close up');
      break;
    case 'roof':
      parts.push('the roof (e.g. a chimney or roof window)');
      break;
    case 'attic':
      parts.push('the attic from inside (rafters, insulation)');
      break;
    default:
      parts.push(facing ? `other photo, towards the ${facing} side` : 'other photo');
  }
  const wall = c.walls?.[0]?.coordinates;
  const cam = c.camera?.position;
  if (wall && wall.length >= 2 && cam && (c.camera?.accuracyM ?? Infinity) <= 30) {
    const d = distanceToSegment(cam, wall[0]!, wall[wall.length - 1]!);
    parts.push(`about ${Math.round(d)} m from the wall`);
  }
  if (c.camera?.headingDeg !== undefined) parts.push(`camera heading ${Math.round(c.camera.headingDeg)}°`);
  if (c.sideSource && c.walls?.length) parts.push(SOURCE_NOTE[c.sideSource]!);
  if (c.qualityWarnings?.length)
    parts.push(`the phone flagged it as ${c.qualityWarnings.join(', ').replace(/_/g, ' ')}`);
  return parts.join(', ');
}

// ---------- which photos the agent sees ----------

const KIND_RANK: Record<string, number> = { wall: 0, corner: 0, roof: 1, eave: 2, attic: 3, other: 4 };

/** The side a photo covers, so the agent gets as many different sides as possible. */
function sideKey(c: RoofPhotoCapture | null): string | null {
  if (!c) return null;
  if (c.kind === 'roof' || c.kind === 'attic') return c.kind;
  return c.facingDeg !== undefined ? compassName(c.facingDeg) : null;
}

/**
 * Picks at most `limit` photos (input newest first): one per side first (walls and corners before
 * the rest, blurry ones last), then the newest of the rest. Photos without capture info keep the old
 * rule, newest first. Returns indexes into `rows`.
 */
export function pickForAgent<T extends { capture: RoofPhotoCapture | null }>(
  rows: T[],
  limit: number,
): number[] {
  if (rows.length <= limit) return rows.map((_, i) => i);
  const blurry = (c: RoofPhotoCapture | null) => (c?.qualityWarnings ?? []).includes('blurry');
  const order = rows
    .map((r, i) => ({ i, c: r.capture }))
    .sort(
      (p, q) =>
        Number(blurry(p.c)) - Number(blurry(q.c)) ||
        (KIND_RANK[p.c?.kind ?? 'other'] ?? 4) - (KIND_RANK[q.c?.kind ?? 'other'] ?? 4) ||
        p.i - q.i,
    );
  const chosen: number[] = [];
  const sides = new Set<string>();
  for (const { i, c } of order) {
    const key = sideKey(c);
    if (key === null || sides.has(key)) continue;
    sides.add(key);
    chosen.push(i);
    if (chosen.length === limit) return chosen.sort((a, b) => a - b);
  }
  for (let i = 0; i < rows.length && chosen.length < limit; i++) if (!chosen.includes(i)) chosen.push(i);
  return chosen.sort((a, b) => a - b);
}

// ---------- the facade reader's walls ----------

/** A wall as the facade reader knows it: id, ends [lon, lat] and outward facing. */
export type WallRef = { id: string; start: [number, number]; end: [number, number]; facingDeg: number };

/** Ends within this of the other segment count as the same wall line (footprint vs LOD2 edges). */
const SAME_LINE_M = 2;

/**
 * The facade walls a photo shows. A guide wall and a facade wall match when one lies along the
 * other: the guide merges short jogs, the facade may split a gable wall in two, so a guide wall can
 * cover several facade walls. A wall photo must also face the same way (within 35°).
 */
export function matchWalls(c: RoofPhotoCapture | null, walls: WallRef[]): string[] {
  if (!c?.walls?.length) return [];
  const out: string[] = [];
  for (const line of c.walls) {
    const a = line.coordinates[0];
    const b = line.coordinates[line.coordinates.length - 1];
    if (!a || !b) continue;
    for (const w of walls) {
      const facadeOnGuide = Math.max(distanceToSegment(w.start, a, b), distanceToSegment(w.end, a, b));
      const guideOnFacade = Math.max(
        distanceToSegment(a, w.start, w.end),
        distanceToSegment(b, w.start, w.end),
      );
      if (Math.min(facadeOnGuide, guideOnFacade) > SAME_LINE_M) continue;
      if (c.kind !== 'corner' && c.facingDeg !== undefined && angleDiff(w.facingDeg, c.facingDeg) > 35)
        continue;
      if (!out.includes(w.id)) out.push(w.id);
    }
  }
  return out;
}

// CC-10: the `captures` part of a photo upload. One JSON array in the same order as `photos`.
// The mock checks it like the API should: a bad entry is a 422 that names the field.
import type { RoofPhotoCapture } from '../generated/aliases';

type FieldError = { field: string; message: string };

const KINDS = new Set(['wall', 'corner', 'eave', 'roof', 'attic', 'other']);
const SOURCES = new Set(['guide', 'device', 'customer']);
const WARNINGS = new Set(['blurry', 'dark', 'overexposed', 'low_resolution']);

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isDegrees = (v: unknown) => isNumber(v) && v >= 0 && v < 360;
const isPosition = (v: unknown) =>
  Array.isArray(v) &&
  v.length === 2 &&
  isNumber(v[0]) &&
  isNumber(v[1]) &&
  Math.abs(v[0]) <= 180 &&
  Math.abs(v[1]) <= 90;

function checkOne(raw: unknown, at: string, errors: FieldError[]): RoofPhotoCapture | null {
  if (raw === null) return null;
  if (!isObject(raw)) {
    errors.push({ field: at, message: 'Pildistamisinfo peab olema objekt või null' });
    return null;
  }
  const bad = (field: string, message: string) => errors.push({ field: `${at}.${field}`, message });
  const before = errors.length;
  if (typeof raw.kind !== 'string' || !KINDS.has(raw.kind)) bad('kind', 'Tundmatu foto liik');
  if (raw.spotId !== undefined && (typeof raw.spotId !== 'string' || raw.spotId.length > 40))
    bad('spotId', 'Kuni 40 märki');
  if (raw.facingDeg !== undefined && !isDegrees(raw.facingDeg))
    bad('facingDeg', 'Suund 0 kuni alla 360 kraadi');
  if (raw.sideSource !== undefined && (typeof raw.sideSource !== 'string' || !SOURCES.has(raw.sideSource)))
    bad('sideSource', 'Tundmatu allikas');
  if (raw.walls !== undefined) {
    if (!Array.isArray(raw.walls) || raw.walls.length > 2) bad('walls', 'Kuni kaks seina');
    else
      raw.walls.forEach((w, i) => {
        const ok =
          isObject(w) &&
          w.type === 'LineString' &&
          Array.isArray(w.coordinates) &&
          w.coordinates.length >= 2 &&
          w.coordinates.every(isPosition);
        if (!ok) bad(`walls[${i}]`, 'Sein peab olema GeoJSON LineString [lon, lat]');
      });
  }
  if (raw.camera !== undefined) {
    const c = raw.camera;
    if (!isObject(c)) bad('camera', 'Kaamera andmed peavad olema objekt');
    else {
      if (c.position !== undefined && !isPosition(c.position)) bad('camera.position', 'Asukoht [lon, lat]');
      if (c.accuracyM !== undefined && !(isNumber(c.accuracyM) && c.accuracyM >= 0))
        bad('camera.accuracyM', 'Täpsus ≥ 0 m');
      if (c.headingDeg !== undefined && !isDegrees(c.headingDeg))
        bad('camera.headingDeg', 'Suund 0 kuni alla 360 kraadi');
      if (c.pitchDeg !== undefined && !(isNumber(c.pitchDeg) && c.pitchDeg >= -90 && c.pitchDeg <= 90))
        bad('camera.pitchDeg', 'Kalle −90 kuni 90 kraadi');
    }
  }
  if (raw.qualityWarnings !== undefined) {
    const q = raw.qualityWarnings;
    if (
      !Array.isArray(q) ||
      q.length > 4 ||
      new Set(q).size !== q.length ||
      !q.every((w) => typeof w === 'string' && WARNINGS.has(w))
    )
      bad('qualityWarnings', 'Tundmatu või korduv hoiatus');
  }
  return errors.length === before ? (raw as RoofPhotoCapture) : null;
}

/** Reads `captures` from the form. Missing part → no captures. */
export async function readCaptures(
  form: FormData | null,
  photoCount: number,
): Promise<{ captures: (RoofPhotoCapture | null)[]; errors: FieldError[] }> {
  const part = form?.get('captures');
  if (part === null || part === undefined) return { captures: [], errors: [] };
  const text = typeof part === 'string' ? part : await part.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { captures: [], errors: [{ field: 'captures', message: 'Pildistamisinfo pole korrektne JSON' }] };
  }
  if (!Array.isArray(parsed) || parsed.length > 10 || parsed.length > photoCount)
    return {
      captures: [],
      errors: [{ field: 'captures', message: 'Massiiv, kuni üks kirje iga foto kohta' }],
    };
  const errors: FieldError[] = [];
  const captures = parsed.map((c, i) => checkOne(c, `captures[${i}]`, errors));
  return { captures, errors };
}

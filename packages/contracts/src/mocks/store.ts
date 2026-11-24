// In-memory mock backend state: requests, session and a controllable clock.
import type {
  MeasurementStatus,
  RoofPhoto,
  RoofPhotoCapture,
  RoofRefinement,
  RoofRequestDetail,
} from '../generated/aliases';
import { addressRoofs, layouts, measurements, refinements, requestTokens, seedRequests } from './data';
import { resetFacades } from './facade';
import { resetOblique } from './oblique';
import { SAMPLE_PHOTO, samplePhotoBytes } from './sample-photo';
import type { Scenario } from './scenario';

/** New requests: queued for 2 s, measuring until 6 s, then final (mvp-plan, foundation 0.4). */
export const QUEUED_MS = 2000;
export const MEASURING_MS = 6000;
/** AI refinement (CC-6): queued for 1 s, running until 5 s, then completed. */
export const REFINING_MS = 5000;

interface Entry {
  detail: RoofRequestDetail;
  token: string;
  /** Simulated measurement: start time + outcome. Undefined = status is fixed (seed data). */
  sim?: { startedAt: number; outcome: Scenario; roofId: string | null };
}

let clockOffsetMs = 0;
export const now = () => Date.now() + clockOffsetMs;

let entries = new Map<string, Entry>();
let loggedIn = false;
/** AI refinements by request id, newest first; `startedAt` marks simulated ones. */
let refinementsByRequest = new Map<string, { r: RoofRefinement; startedAt?: number }[]>();
/** AI reviews on the building step (CC-8) by building id, newest first. */
let refinementsByBuilding = new Map<string, { r: RoofRefinement; startedAt?: number }[]>();
/** Customer photos (CC-7) by request id, oldest first, with the bytes the content endpoint returns. */
let photosByRequest = new Map<string, { photo: RoofPhoto; bytes: Uint8Array; type: string }[]>();
/** CC-10: capture info of building-step photos (CC-9), by photo id. The mock does not keep their bytes. */
let buildingCaptures = new Map<string, RoofPhotoCapture | null>();

/** CC-7 limits, the same as the API. */
export const MAX_PHOTOS = 10;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
/** Photos the AI agent sees in one refinement (newest first). */
export const MAX_AGENT_PHOTOS = 4;
const RETENTION_MONTHS = 24;
/**
 * CC-10 (FE-11.3): the seeded photo came through the photo guide: the wall facing closest to south, taken
 * straight on from 10 m, side confirmed by the phone. So the admin shows the photo on the plan.
 */
function seedCapture(footprint: number[][] | undefined): RoofPhotoCapture | null {
  const ring = footprint ?? [];
  if (ring.length < 4) return null;
  const [lon0 = 0, lat0 = 0] = ring[0]!;
  const kLat = 111_320;
  const kLon = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  const xy = ring.map(([lon = 0, lat = 0]) => [(lon - lon0) * kLon, (lat - lat0) * kLat] as const);
  let area = 0;
  for (let i = 0; i + 1 < xy.length; i++) area += xy[i]![0] * xy[i + 1]![1] - xy[i + 1]![0] * xy[i]![1];
  let best: { i: number; facing: number; off: number; n: readonly [number, number] } | null = null;
  for (let i = 0; i + 1 < xy.length; i++) {
    const [ax, ay] = xy[i]!;
    const [bx, by] = xy[i + 1]!;
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 4) continue;
    // outward normal: right of the edge for a counter-clockwise ring, left for a clockwise one
    const n =
      area > 0
        ? ([(by - ay) / len, -(bx - ax) / len] as const)
        : ([-(by - ay) / len, (bx - ax) / len] as const);
    const facing = ((Math.atan2(n[0], n[1]) * 180) / Math.PI + 360) % 360;
    const off = Math.abs(facing - 180);
    if (!best || off < best.off) best = { i, facing, off, n };
  }
  if (!best) return null;
  const a = ring[best.i]!;
  const b = ring[best.i + 1]!;
  const round = (v: number) => Math.round(v * 1e7) / 1e7;
  const mid = [((a[0] ?? 0) + (b[0] ?? 0)) / 2, ((a[1] ?? 0) + (b[1] ?? 0)) / 2];
  const facingDeg = Math.round(best.facing);
  return {
    kind: 'wall',
    spotId: 'W1',
    walls: [{ type: 'LineString', coordinates: [a.map(round), b.map(round)] }],
    facingDeg,
    sideSource: 'device',
    camera: {
      position: [round(mid[0]! + (best.n[0] * 10) / kLon), round(mid[1]! + (best.n[1] * 10) / kLat)],
      accuracyM: 6,
      headingDeg: (facingDeg + 180) % 360,
      pitchDeg: 4,
    },
  };
}

/** The seeded photo of the Pilliroo tn 11 request. */
export const SEED_PHOTO_ID = '6f0c2b1e-9d4a-4c51-8e2f-2a7b3c9d1e11';
const PILLIROO_REQUEST_ID = '435acb8b-8214-424d-a053-dd3ddaf5fb43';

export const session = {
  get loggedIn() {
    return loggedIn;
  },
  set loggedIn(v: boolean) {
    loggedIn = v;
  },
};

function seed() {
  entries = new Map(
    seedRequests.map((d) => [d.id, { detail: structuredClone(d), token: requestTokens[d.id] ?? '' }]),
  );
  refinementsByRequest = new Map();
  refinementsByBuilding = new Map();
  photosByRequest = new Map();
  buildingCaptures = new Map();
  // CC-11: oblique aerial photos of the Pilliroo request
  resetOblique(PILLIROO_REQUEST_ID);
  // CC-12: no facade reading until one is made
  resetFacades(PILLIROO_REQUEST_ID);
  const pilliroo = seedRequests.find((d) => d.id === PILLIROO_REQUEST_ID);
  if (pilliroo) {
    const createdAt = new Date(Date.parse(pilliroo.createdAt) + 10 * 60_000);
    const capture = seedCapture(pilliroo.measurement?.building.footprint.coordinates[0]);
    photosByRequest.set(PILLIROO_REQUEST_ID, [
      {
        photo: {
          id: SEED_PHOTO_ID,
          createdAt: createdAt.toISOString(),
          expiresAt: expiresAt(createdAt),
          ...SAMPLE_PHOTO,
          ...(capture ? { capture } : {}),
        },
        bytes: samplePhotoBytes(),
        type: 'image/jpeg',
      },
    ]);
  }
  for (const d of seedRequests) {
    const roofId = d.measurement ? findRoofId(d) : null;
    const seeded = roofId ? refinements[roofId] : undefined;
    if (seeded)
      refinementsByRequest.set(
        d.id,
        seeded.map((r) => ({ r: structuredClone(r) })),
      );
  }
}
seed();

/** Test/dev helpers: reset state, move the clock forward. */
export const mockControl = {
  reset() {
    clockOffsetMs = 0;
    loggedIn = false;
    seed();
  },
  advance(ms: number) {
    clockOffsetMs += ms;
  },
};

function finalStatus(outcome: Scenario, roofId: string | null): MeasurementStatus {
  if (outcome === 'failed') return 'failed';
  if (outcome === 'needs_manual' || !roofId) return 'needs_manual_review';
  return 'measured';
}

/** Applies the simulated state machine and returns the current detail. */
export function current(id: string): Entry | undefined {
  const e = entries.get(id);
  if (!e?.sim) return e;
  const elapsed = now() - e.sim.startedAt;
  const d = e.detail;
  if (elapsed < QUEUED_MS) {
    d.measurementStatus = 'queued';
  } else if (elapsed < MEASURING_MS) {
    d.measurementStatus = 'measuring';
  } else {
    const status = finalStatus(e.sim.outcome, e.sim.roofId);
    if (d.measurementStatus !== status) {
      d.measurementStatus = status;
      d.updatedAt = new Date(e.sim.startedAt + MEASURING_MS).toISOString();
      if (status === 'measured') {
        d.measurement = structuredClone(measurements[e.sim.roofId!]!);
        d.layout = structuredClone(layouts[e.sim.roofId!]!);
        d.measurementError = null;
      } else if (status === 'failed') {
        d.measurementError = {
          code: 'PROVIDER_ERROR',
          message: 'Andmeallikas ei vastanud pärast 3 katset (mock).',
        };
      } else {
        d.measurementError = e.sim.roofId
          ? { code: 'NO_ROOF_DATA', message: 'Hoone kohta puuduvad katuse 3D-andmed (mock).' }
          : { code: 'NO_ROOF_DATA', message: 'Selle aadressi kohta pole mock-andmeid.' };
      }
    }
  }
  return e;
}

export function all(): RoofRequestDetail[] {
  return [...entries.keys()].map((id) => current(id)!.detail);
}

export function create(detail: RoofRequestDetail, token: string, outcome: Scenario): void {
  const roofId = addressRoofs[detail.address.id] ?? null;
  const skipped = detail.buildingId === null;
  if (skipped) {
    detail.measurementStatus = 'needs_manual_review';
    detail.measurementError = {
      code: 'CUSTOMER_SKIPPED_BUILDING',
      message: 'Klient ei leidnud hoonet kaardilt.',
    };
    entries.set(detail.id, { detail, token });
    return;
  }
  entries.set(detail.id, { detail, token, sim: { startedAt: now(), outcome, roofId } });
}

/** Restart measurement (remeasure). */
export function restart(id: string, outcome: Scenario): void {
  const e = entries.get(id)!;
  const roofId = addressRoofs[e.detail.address.id] ?? (e.detail.measurement ? findRoofId(e.detail) : null);
  e.detail.measurement = null;
  e.detail.layout = null;
  e.detail.measurementError = null;
  e.sim = { startedAt: now(), outcome, roofId };
}

function findRoofId(d: RoofRequestDetail): string | null {
  return Object.keys(measurements).find((k) => measurements[k]!.id === d.measurement?.id) ?? null;
}

// ---------- AI refinements (CC-6) ----------

function advanceRefinement(item: { r: RoofRefinement; startedAt?: number }, d: RoofRequestDetail): void {
  if (item.startedAt === undefined || item.r.status === 'completed') return;
  const elapsed = now() - item.startedAt;
  if (elapsed < 1000) {
    item.r.status = 'queued';
    return;
  }
  if (elapsed < REFINING_MS) {
    item.r.status = 'running';
    return;
  }
  // done: the fixture review for a known roof, otherwise "no differences found"
  const roofId = findRoofId(d);
  const template = roofId ? refinements[roofId]?.[0] : undefined;
  const panels = d.layout?.totals.panelCount ?? 0;
  const kwp = d.layout?.totals.kwp ?? 0;
  Object.assign(
    item.r,
    template
      ? { ...structuredClone(template), id: item.r.id, createdAt: item.r.createdAt }
      : {
          imagery: 'Maa- ja Ruumiamet, ortofoto (EESTIFOTO)',
          summary: 'Ortofotol mudeliga võrreldes erinevusi ei leitud (mock).',
          confidence: 0.5,
          obstacles: [],
          facetFindings: [],
          layoutImpact: d.layout
            ? { panelCountBefore: panels, panelCountAfter: panels, kwpBefore: kwp, kwpAfter: kwp }
            : null,
          costUsd: null,
          error: null,
        },
    {
      status: 'completed',
      measurementId: d.measurement?.id ?? item.r.measurementId,
      finishedAt: new Date(item.startedAt + REFINING_MS).toISOString(),
    },
  );
}

export function refinementsOf(id: string): RoofRefinement[] {
  const d = current(id)?.detail;
  const list = refinementsByRequest.get(id) ?? [];
  if (d) for (const item of list) advanceRefinement(item, d);
  return list.map((i) => i.r);
}

/** Starts a simulated refinement of the request's measurement. */
export function startRefinement(id: string): RoofRefinement {
  const d = current(id)!.detail;
  const r: RoofRefinement = {
    id: crypto.randomUUID(),
    measurementId: d.measurement!.id,
    status: 'queued',
    createdAt: new Date(now()).toISOString(),
    finishedAt: null,
    model: 'claude-opus-5-5',
    imagery: null,
    summary: null,
    confidence: null,
    obstacles: [],
    facetFindings: [],
    layoutImpact: null,
    costUsd: null,
    error: null,
  };
  // CC-7: the agent sees the newest customer photos
  const photoIds = (photosByRequest.get(id) ?? [])
    .map((p) => p.photo.id)
    .reverse()
    .slice(0, MAX_AGENT_PHOTOS);
  if (photoIds.length > 0) r.photoIds = photoIds;
  refinementsByRequest.set(id, [{ r, startedAt: now() }, ...(refinementsByRequest.get(id) ?? [])]);
  return structuredClone(r);
}

/** The fixture roof of a building as a request-like detail, so building reviews advance like request ones. */
function buildingDetail(roofId: string): RoofRequestDetail {
  return { measurement: measurements[roofId] ?? null, layout: layouts[roofId] ?? null } as RoofRequestDetail;
}

/** CC-8: AI reviews of a building on the building step, newest first. */
export function buildingRefinementsOf(buildingId: string, roofId: string): RoofRefinement[] {
  const list = refinementsByBuilding.get(buildingId) ?? [];
  for (const item of list) advanceRefinement(item, buildingDetail(roofId));
  return list.map((i) => ({ ...structuredClone(i.r), measurementId: i.r.id }));
}

/** CC-8: a running or earlier review of the building is returned instead of starting a new one. */
export function startBuildingRefinement(buildingId: string, roofId: string): RoofRefinement {
  const existing = buildingRefinementsOf(buildingId, roofId)[0];
  if (existing && existing.status !== 'failed') return existing;
  const id = crypto.randomUUID();
  const r: RoofRefinement = {
    id,
    measurementId: id,
    status: 'queued',
    createdAt: new Date(now()).toISOString(),
    finishedAt: null,
    model: 'claude-opus-5-5',
    imagery: null,
    summary: null,
    confidence: null,
    obstacles: [],
    facetFindings: [],
    layoutImpact: null,
    costUsd: null,
    error: null,
  };
  refinementsByBuilding.set(buildingId, [
    { r, startedAt: now() },
    ...(refinementsByBuilding.get(buildingId) ?? []),
  ]);
  return structuredClone(r);
}

// ---------- Customer photos (CC-7) ----------

function expiresAt(createdAt: Date): string {
  const d = new Date(createdAt);
  d.setUTCMonth(d.getUTCMonth() + RETENTION_MONTHS);
  return d.toISOString();
}

export function photosOf(id: string): RoofPhoto[] {
  return (photosByRequest.get(id) ?? []).map((p) => structuredClone(p.photo));
}

export function photoContent(id: string, photoId: string): { bytes: Uint8Array; type: string } | undefined {
  return photosByRequest.get(id)?.find((p) => p.photo.id === photoId);
}

/** Stores uploaded photos as they are (the API strips metadata and downscales; the mock does not). */
export function addPhotos(
  id: string,
  files: {
    bytes: Uint8Array;
    type: string;
    widthPx: number;
    heightPx: number;
    capture?: RoofPhotoCapture | null;
  }[],
): RoofPhoto[] {
  const list = photosByRequest.get(id) ?? [];
  const createdAt = new Date(now());
  const added = files.map((f) => ({
    photo: {
      id: crypto.randomUUID(),
      createdAt: createdAt.toISOString(),
      expiresAt: expiresAt(createdAt),
      widthPx: f.widthPx,
      heightPx: f.heightPx,
      sizeBytes: Math.max(1, f.bytes.byteLength),
      ...(f.capture ? { capture: structuredClone(f.capture) } : {}),
    },
    bytes: f.bytes,
    type: f.type,
  }));
  photosByRequest.set(id, [...list, ...added]);
  return added.map((a) => structuredClone(a.photo));
}

/** CC-10: remembers a building-step photo's capture info (tests and the admin view read it back). */
export function keepBuildingCapture(photoId: string, capture: RoofPhotoCapture | null): void {
  buildingCaptures.set(photoId, capture);
}

export function buildingCapture(photoId: string): RoofPhotoCapture | null | undefined {
  return buildingCaptures.get(photoId);
}

// In-memory mock backend state: requests, session and a controllable clock.
import type { MeasurementStatus, RoofRequestDetail } from '../generated/aliases';
import { addressRoofs, layouts, measurements, requestTokens, seedRequests } from './data';
import type { Scenario } from './scenario';

/** New requests: queued for 2 s, measuring until 6 s, then final (mvp-plan, foundation 0.4). */
export const QUEUED_MS = 2000;
export const MEASURING_MS = 6000;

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

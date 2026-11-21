'use client';

// Customer flow state (FE-1.3): what the customer has chosen so far, kept across pages and reloads.
// In memory + sessionStorage backup, so a refresh mid-flow keeps the data but a new tab starts clean.
// Storage can be missing or throw (private mode, blocked site data): the flow then works in memory only.
import type { AddressSuggestion } from '@roofit/contracts';
import { useCallback, useSyncExternalStore } from 'react';

export interface FlowState {
  address: AddressSuggestion | null;
  /** Building confirmed on the map (FE-2.3). `null` = "my house is not on the map", undefined = not chosen yet. */
  buildingId?: string | null;
  /** The request sent in step 3 (FE-3.2): the status page needs both, the token is shown only once. */
  submitted?: SubmittedRequest;
  /** CC-9: photos uploaded on the building step, sent with the request when the building matches. */
  photos?: { buildingId: string; ids: string[] };
}

export interface SubmittedRequest {
  id: string;
  publicToken: string;
}

const STORAGE_KEY = 'roofit.flow.v1';
const EMPTY: FlowState = { address: null };

let state: FlowState = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

function isAddress(x: unknown): x is AddressSuggestion {
  if (typeof x !== 'object' || x === null) return false;
  const a = x as Record<string, unknown>;
  return (
    typeof a.id === 'string' &&
    typeof a.label === 'string' &&
    typeof a.lat === 'number' &&
    typeof a.lng === 'number'
  );
}

/** Accepts only data this module wrote; anything else (old version, hand-edited) starts the flow over. */
export function parseFlowState(raw: string | null): FlowState {
  if (!raw) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return EMPTY;
    const d = data as Record<string, unknown>;
    if (!isAddress(d.address)) return EMPTY;
    const next: FlowState = { address: d.address };
    if (typeof d.buildingId === 'string' || d.buildingId === null) next.buildingId = d.buildingId;
    const sub = d.submitted as Record<string, unknown> | undefined;
    if (sub && typeof sub.id === 'string' && typeof sub.publicToken === 'string')
      next.submitted = { id: sub.id, publicToken: sub.publicToken };
    const ph = d.photos as Record<string, unknown> | undefined;
    if (
      ph &&
      typeof ph.buildingId === 'string' &&
      Array.isArray(ph.ids) &&
      ph.ids.every((i) => typeof i === 'string')
    )
      next.photos = { buildingId: ph.buildingId, ids: ph.ids as string[] };
    return next;
  } catch {
    return EMPTY;
  }
}

function load(): void {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  try {
    state = parseFlowState(window.sessionStorage.getItem(STORAGE_KEY));
  } catch {
    state = EMPTY;
  }
}

function persist(): void {
  try {
    if (state.address) window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage unavailable: keep going in memory.
  }
}

function emit(next: FlowState): void {
  state = next;
  persist();
  for (const l of listeners) l();
}

export const flowStore = {
  get(): FlowState {
    load();
    return state;
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** A new address starts the flow over: later choices belonged to the old address. */
  setAddress(address: AddressSuggestion): void {
    load();
    if (state.address?.id === address.id) return;
    emit({ address });
  },
  /** A different building is a different request: forget an earlier submission. */
  setBuilding(buildingId: string | null): void {
    load();
    if (state.buildingId === buildingId) return;
    // photos of this building (uploaded before it was confirmed) stay; others are dropped
    const photos = state.photos && state.photos.buildingId === buildingId ? { photos: state.photos } : {};
    emit({ address: state.address, buildingId, ...photos });
  },
  addPhotos(buildingId: string, ids: string[]): void {
    load();
    const before = state.photos?.buildingId === buildingId ? state.photos.ids : [];
    emit({ ...state, photos: { buildingId, ids: [...before, ...ids] } });
  },
  setSubmitted(submitted: SubmittedRequest): void {
    load();
    emit({ ...state, submitted });
  },
  reset(): void {
    load();
    emit(EMPTY);
  },
};

const getServerState = () => EMPTY;
const subscribeNoop = () => () => {};

/**
 * Flow state for client components. `hydrated` is false during the server render and hydration
 * (state is still empty there), so guards like "no address → back to /" must wait for it.
 */
export function useFlow() {
  const flow = useSyncExternalStore(flowStore.subscribe, flowStore.get, getServerState);
  const hydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const setAddress = useCallback((a: AddressSuggestion) => flowStore.setAddress(a), []);
  const setBuilding = useCallback((id: string | null) => flowStore.setBuilding(id), []);
  const setSubmitted = useCallback((s: SubmittedRequest) => flowStore.setSubmitted(s), []);
  const addPhotos = useCallback((b: string, ids: string[]) => flowStore.addPhotos(b, ids), []);
  return { ...flow, hydrated, setAddress, setBuilding, setSubmitted, addPhotos, reset: flowStore.reset };
}

/** Test helper: forget the in-memory copy so the next read comes from sessionStorage again. */
export function __resetFlowStoreForTests(): void {
  state = EMPTY;
  loaded = false;
  listeners.clear();
}

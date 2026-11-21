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
  setBuilding(buildingId: string | null): void {
    load();
    emit({ ...state, buildingId });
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
  return { ...flow, hydrated, setAddress, setBuilding, reset: flowStore.reset };
}

/** Test helper: forget the in-memory copy so the next read comes from sessionStorage again. */
export function __resetFlowStoreForTests(): void {
  state = EMPTY;
  loaded = false;
  listeners.clear();
}

// Correction mode (FE-10.1, ADR 0003 D): the local list of correction operations with undo/redo, and the
// mapping of 422 `errors[].field` paths (e.g. "ops[1].facetId") back to operations and facets.
// The client only describes operations; the server computes every area (dry run).
import type { CorrectionOp, RoofMeasurement } from '@roofit/contracts';

/** Contract limit (MeasurementCorrection.ops maxItems). */
export const MAX_OPS = 50;
/** Contract limits for OverhangOp.eaveM / rakeM. */
export const OVERHANG_MAX_M = 2;

export interface OpHistory {
  past: CorrectionOp[][];
  present: CorrectionOp[];
  future: CorrectionOp[][];
}

export type OpAction =
  | { type: 'add'; op: CorrectionOp }
  | { type: 'remove'; index: number }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'clear' };

export const EMPTY_HISTORY: OpHistory = { past: [], present: [], future: [] };

const commit = (h: OpHistory, present: CorrectionOp[]): OpHistory => ({
  past: [...h.past, h.present],
  present,
  future: [],
});

/** Every change to the list (add, remove, clear) is one undo step; undo/redo walk those steps. */
export function opHistoryReducer(h: OpHistory, action: OpAction): OpHistory {
  switch (action.type) {
    case 'add':
      return h.present.length >= MAX_OPS ? h : commit(h, [...h.present, action.op]);
    case 'remove':
      return action.index < 0 || action.index >= h.present.length
        ? h
        : commit(
            h,
            h.present.filter((_, i) => i !== action.index),
          );
    case 'clear':
      return h.present.length === 0 ? h : commit(h, []);
    case 'undo': {
      const prev = h.past[h.past.length - 1];
      return prev ? { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] } : h;
    }
    case 'redo': {
      const [next, ...rest] = h.future;
      return next ? { past: [...h.past, h.present], present: next, future: rest } : h;
    }
  }
}

export interface OpErrorTargets {
  /** Operation indexes named by the errors (ops[i]…). */
  opIndexes: Set<number>;
  /** Facets to highlight: the facetId of each named operation. */
  facetIds: Set<string>;
  /** One line per error, with its operation index when known. */
  messages: { opIndex: number | null; field: string; message: string }[];
}

const OP_PATH = /^ops\[(\d+)\]/;

/** 422 field errors (ApiError.fieldErrors) → which operations and facets to highlight. */
export function opErrorTargets(
  fieldErrors: Record<string, string>,
  ops: readonly CorrectionOp[],
): OpErrorTargets {
  const out: OpErrorTargets = { opIndexes: new Set(), facetIds: new Set(), messages: [] };
  for (const [field, message] of Object.entries(fieldErrors)) {
    const m = OP_PATH.exec(field);
    const index = m ? Number(m[1]) : null;
    out.messages.push({ opIndex: index, field, message });
    if (index === null || index >= ops.length) continue;
    out.opIndexes.add(index);
    const op = ops[index]!;
    if ('facetId' in op && op.facetId) out.facetIds.add(op.facetId);
    if (op.type === 'overhang' && op.facetIds) op.facetIds.forEach((id) => out.facetIds.add(id));
  }
  return out;
}

const DECIMAL = /^-?\d+(?:[.,]\d+)?$/;

/** "0,5" / "0.5" / "-1,25" → number; anything else → null. Estonian decimal comma is the norm. */
export function parseDecimal(s: string): number | null {
  const v = s.trim();
  return DECIMAL.test(v) ? Number(v.replace(',', '.')) : null;
}

/**
 * Facets whose geometry or area differs between the base and the server's preview (or that are new).
 * A comparison of server numbers for highlighting, not an area computation.
 */
export function changedFacetIds(base: RoofMeasurement, preview: RoofMeasurement): string[] {
  const before = new Map(base.facets.map((f) => [f.id, f]));
  return preview.facets
    .filter((f) => {
      const b = before.get(f.id);
      return (
        !b ||
        Math.abs(b.areaSlopedM2 - f.areaSlopedM2) > 1e-3 ||
        JSON.stringify(b.polygon.coordinates) !== JSON.stringify(f.polygon.coordinates)
      );
    })
    .map((f) => f.id);
}

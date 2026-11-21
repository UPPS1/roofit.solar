import type { CorrectionOp, RoofMeasurement } from '@roofit/contracts';
import pilliroo from '@roofit/contracts/fixtures/measurements/pilliroo-11.json';
import pillirooCorrected from '@roofit/contracts/fixtures/measurements/pilliroo-11-corrected.json';
import { describe, expect, it } from 'vitest';
import {
  changedFacetIds,
  EMPTY_HISTORY,
  MAX_OPS,
  opErrorTargets,
  opHistoryReducer,
  parseDecimal,
  type OpAction,
  type OpHistory,
} from './correction-ops';

const fill: CorrectionOp = { type: 'fillNotches', facetId: 'F1' };
const overhang: CorrectionOp = { type: 'overhang', eaveM: 0.5, rakeM: 0.3, facetIds: null };
const remove: CorrectionOp = { type: 'removeFacet', facetId: 'F4' };

const run = (...actions: OpAction[]): OpHistory => actions.reduce(opHistoryReducer, EMPTY_HISTORY);

describe('opHistoryReducer (operation list with undo/redo)', () => {
  it('adds operations in order', () => {
    expect(run({ type: 'add', op: fill }, { type: 'add', op: overhang }).present).toEqual([fill, overhang]);
  });

  it('undo and redo walk the changes; a new change drops the redo steps', () => {
    let h = run({ type: 'add', op: fill }, { type: 'add', op: overhang });
    h = opHistoryReducer(h, { type: 'undo' });
    expect(h.present).toEqual([fill]);
    h = opHistoryReducer(h, { type: 'undo' });
    expect(h.present).toEqual([]);
    expect(opHistoryReducer(h, { type: 'undo' })).toBe(h); // nothing left to undo
    h = opHistoryReducer(h, { type: 'redo' });
    expect(h.present).toEqual([fill]);
    h = opHistoryReducer(h, { type: 'add', op: remove });
    expect(h.present).toEqual([fill, remove]);
    expect(h.future).toEqual([]);
    expect(opHistoryReducer(h, { type: 'redo' })).toBe(h);
  });

  it('removing one operation and clearing are undoable steps', () => {
    let h = run({ type: 'add', op: fill }, { type: 'add', op: overhang }, { type: 'add', op: remove });
    h = opHistoryReducer(h, { type: 'remove', index: 1 });
    expect(h.present).toEqual([fill, remove]);
    h = opHistoryReducer(h, { type: 'clear' });
    expect(h.present).toEqual([]);
    h = opHistoryReducer(h, { type: 'undo' });
    expect(h.present).toEqual([fill, remove]);
    h = opHistoryReducer(h, { type: 'undo' });
    expect(h.present).toEqual([fill, overhang, remove]);
  });

  it('ignores invalid removes and stops at the contract limit of 50', () => {
    const h = run({ type: 'add', op: fill });
    expect(opHistoryReducer(h, { type: 'remove', index: 3 })).toBe(h);
    const full = run(...Array.from({ length: MAX_OPS }, () => ({ type: 'add', op: fill }) as const));
    expect(full.present).toHaveLength(MAX_OPS);
    expect(opHistoryReducer(full, { type: 'add', op: remove })).toBe(full);
  });
});

describe('opErrorTargets (422 errors[].field → operation and facet)', () => {
  const ops = [overhang, fill, { ...overhang, facetIds: ['F2', 'F3'] }] as CorrectionOp[];

  it('maps ops[i].facetId to the operation and its facet', () => {
    const t = opErrorTargets({ 'ops[1].facetId': 'Tundmatu tahk: F1' }, ops);
    expect([...t.opIndexes]).toEqual([1]);
    expect([...t.facetIds]).toEqual(['F1']);
    expect(t.messages).toEqual([{ opIndex: 1, field: 'ops[1].facetId', message: 'Tundmatu tahk: F1' }]);
  });

  it('a bare ops[i] path and overhang facetIds also count; non-op paths have no index', () => {
    const t = opErrorTargets({ 'ops[2]': 'Geomeetria viga', ops: 'Operatsioone peab olema 1–50' }, ops);
    expect([...t.opIndexes]).toEqual([2]);
    expect([...t.facetIds].sort()).toEqual(['F2', 'F3']);
    expect(t.messages.find((m) => m.field === 'ops')?.opIndex).toBeNull();
  });

  it('ignores indexes outside the list', () => {
    const t = opErrorTargets({ 'ops[7].facetId': 'x' }, ops);
    expect(t.opIndexes.size).toBe(0);
    expect(t.messages).toHaveLength(1);
  });
});

describe('parseDecimal', () => {
  it.each([
    ['0,5', 0.5],
    ['0.5', 0.5],
    [' 2 ', 2],
    ['-1,25', -1.25],
  ])('%s → %s', (s, n) => expect(parseDecimal(s)).toBe(n));

  it.each(['', 'abc', '1,2,3', '0,'])('rejects %j', (s) => expect(parseDecimal(s)).toBeNull());
});

describe('changedFacetIds', () => {
  it('Pilliroo fillNotches changes only the NW facet (F1)', () => {
    expect(
      changedFacetIds(
        pilliroo as unknown as RoofMeasurement,
        pillirooCorrected as unknown as RoofMeasurement,
      ),
    ).toEqual(['F1']);
  });

  it('nothing changed → empty', () => {
    const m = pilliroo as unknown as RoofMeasurement;
    expect(changedFacetIds(m, structuredClone(m))).toEqual([]);
  });
});

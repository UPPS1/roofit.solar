// BE-4.3: every allowed and forbidden measurement status transition.
import { describe, expect, it } from 'vitest';
import type { MeasurementStatus } from '../../src/generated/prisma/client';
import { ConflictError } from '../../src/errors';
import {
  canTransition,
  isFinal,
  transition,
  type MeasurementEvent,
} from '../../src/modules/roof-requests/state';

const STATUSES: MeasurementStatus[] = ['queued', 'measuring', 'measured', 'needs_manual_review', 'failed'];
const EVENTS: MeasurementEvent[] = ['start', 'measured', 'manual_review', 'failed', 'remeasure'];

const ALLOWED: [MeasurementStatus, MeasurementEvent, MeasurementStatus][] = [
  ['queued', 'start', 'measuring'],
  ['measuring', 'measured', 'measured'],
  ['measuring', 'manual_review', 'needs_manual_review'],
  ['measuring', 'failed', 'failed'],
  ['measured', 'remeasure', 'queued'],
  ['needs_manual_review', 'remeasure', 'queued'],
  ['failed', 'remeasure', 'queued'],
];

describe('measurement state machine (BE-4.3)', () => {
  it.each(ALLOWED)('%s + %s → %s', (from, event, to) => {
    expect(transition(from, event)).toBe(to);
    expect(canTransition(from, event)).toBe(true);
  });

  it('refuses every other transition with a ConflictError', () => {
    const allowed = new Set(ALLOWED.map(([from, event]) => `${from}|${event}`));
    let refused = 0;
    for (const from of STATUSES) {
      for (const event of EVENTS) {
        if (allowed.has(`${from}|${event}`)) continue;
        expect(canTransition(from, event), `${from}+${event}`).toBe(false);
        expect(() => transition(from, event), `${from}+${event}`).toThrow(ConflictError);
        refused += 1;
      }
    }
    // 5 statuses x 5 events, minus the 7 allowed
    expect(refused).toBe(STATUSES.length * EVENTS.length - ALLOWED.length);
  });

  it('cannot measure twice or start a request that is already measuring', () => {
    expect(() => transition('measuring', 'start')).toThrow(/is measuring/);
    expect(() => transition('measured', 'measured')).toThrow(ConflictError);
  });

  it('knows which statuses are final', () => {
    const final: MeasurementStatus[] = ['measured', 'needs_manual_review', 'failed'];
    const running: MeasurementStatus[] = ['queued', 'measuring'];
    expect(final.every(isFinal)).toBe(true);
    expect(running.some(isFinal)).toBe(false);
  });
});

// Measurement status state machine (BE-4.3). A pure function, so every transition is testable.
import type { MeasurementStatus } from '../../generated/prisma/client';
import { ConflictError } from '../../errors';

export type MeasurementEvent = 'start' | 'measured' | 'manual_review' | 'failed' | 'remeasure';

/** queued → measuring → measured | needs_manual_review | failed; any final state → queued (remeasure). */
const TRANSITIONS: Record<MeasurementStatus, Partial<Record<MeasurementEvent, MeasurementStatus>>> = {
  queued: { start: 'measuring' },
  measuring: { measured: 'measured', manual_review: 'needs_manual_review', failed: 'failed' },
  measured: { remeasure: 'queued' },
  needs_manual_review: { remeasure: 'queued' },
  failed: { remeasure: 'queued' },
};

/** The status after `event`, or `ConflictError` when the transition is not allowed. */
export function transition(current: MeasurementStatus, event: MeasurementEvent): MeasurementStatus {
  const next = TRANSITIONS[current][event];
  if (next === undefined) {
    throw new ConflictError(`Cannot ${event} a request that is ${current}`, 'INVALID_STATE');
  }
  return next;
}

export function canTransition(current: MeasurementStatus, event: MeasurementEvent): boolean {
  return TRANSITIONS[current][event] !== undefined;
}

/** Measuring is over: nothing is queued or running any more. */
export const isFinal = (status: MeasurementStatus): boolean =>
  status === 'measured' || status === 'needs_manual_review' || status === 'failed';

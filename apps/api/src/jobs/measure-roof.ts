// The measure-roof job (BE-4.2, BE-6.1).
//
// building → roof data (RoofDataProvider: fixture or LOD2) → RoofMeasurement + raw → default
// layout → measured. Errors (backend.md BE-6.1):
// - no building chosen / no roof data / unusable geometry → needs_manual_review (no retry: retrying
//   cannot help, a person has to measure the roof);
// - a technical error → the queue retries; the status stays `measuring` and only the last attempt
//   sets `failed`.
import type { MeasurementError } from '@roofit/contracts';
import { GeometryError } from '@roofit/roof-geometry';
import type { Db } from '../db';
import { createRoofRequestRepo } from '../modules/roof-requests/repo';
import { transition } from '../modules/roof-requests/state';
import type { RoofDataProvider } from '../providers/roof-data/types';
import { SINGLE_ATTEMPT, type JobContext } from './queue';

export const MEASURE_ROOF_JOB = 'measure-roof';
export type MeasureRoofJob = { requestId: string };

export type MeasureRoofDeps = {
  db: Db;
  roofData: RoofDataProvider;
  log?: { info: (o: object, m: string) => void; warn: (o: object, m: string) => void };
  now?: () => Date;
  /**
   * Runs after a successful measurement, e.g. queueing the AI refinement (AI-1, AI_REFINEMENT=auto).
   * Its failure is logged and never fails the measurement.
   */
  onMeasured?: (requestId: string) => Promise<void>;
};

const MESSAGES = {
  CUSTOMER_SKIPPED_BUILDING: 'Klient ei leidnud hoonet kaardilt, katus mõõdetakse käsitsi.',
  NO_ROOF_DATA: 'Hoone kohta puuduvad katuse 3D-andmed.',
  GEOMETRY_INVALID: 'Hoone 3D-andmeid ei õnnestunud automaatselt mõõta.',
  PROVIDER_ERROR: 'Mõõtmine ebaõnnestus tehnilisel põhjusel.',
} as const;

/**
 * queued → measuring → measured | needs_manual_review | failed.
 * A retry (attempt > 1) continues a request that is still `measuring`; anything else that is not
 * `queued` is skipped, so a redelivered job cannot measure twice.
 */
export function createMeasureRoofHandler(deps: MeasureRoofDeps) {
  const { db, roofData } = deps;
  const now = deps.now ?? (() => new Date());

  return async function measureRoof(
    { requestId }: MeasureRoofJob,
    ctx: JobContext = SINGLE_ATTEMPT,
  ): Promise<void> {
    const repo = createRoofRequestRepo(db);
    const request = await repo.findById(requestId);
    if (request === null) {
      deps.log?.warn({ requestId }, 'measure-roof: no such request');
      return;
    }
    const retrying = ctx.attempt > 1 && request.measurementStatus === 'measuring';
    if (request.measurementStatus !== 'queued' && !retrying) {
      deps.log?.info({ requestId, status: request.measurementStatus }, 'measure-roof: not queued, skipped');
      return;
    }
    if (!retrying) await repo.setStatus(requestId, transition(request.measurementStatus, 'start'));

    const manualReview = async (code: keyof typeof MESSAGES, detail?: string) => {
      const error: MeasurementError = { code, message: MESSAGES[code] };
      await repo.setStatus(requestId, transition('measuring', 'manual_review'), error);
      deps.log?.info({ requestId, code, detail }, 'measure-roof: needs manual review');
    };

    // the customer could not find the building on the map (BE-4.1)
    if (request.buildingId === null) {
      await manualReview('CUSTOMER_SKIPPED_BUILDING');
      return;
    }

    let data;
    try {
      data = await roofData.measure(request.buildingId);
      if (data === null) {
        await manualReview('NO_ROOF_DATA');
        return;
      }
      await repo.saveMeasurement(
        requestId,
        { ...data.measurement, measuredAt: data.measurement.measuredAt ?? now().toISOString() },
        data.layout,
        data.raw,
      );
    } catch (err) {
      if (err instanceof GeometryError) {
        await manualReview('GEOMETRY_INVALID', err.message);
        return;
      }
      if (ctx.lastAttempt) {
        await repo.setStatus(requestId, transition('measuring', 'failed'), {
          code: 'PROVIDER_ERROR',
          message: MESSAGES.PROVIDER_ERROR,
        });
        deps.log?.warn({ requestId, attempt: ctx.attempt, err: String(err) }, 'measure-roof: failed');
      } else {
        deps.log?.warn(
          { requestId, attempt: ctx.attempt, err: String(err) },
          'measure-roof: attempt failed, will retry',
        );
      }
      throw err;
    }

    deps.log?.info({ requestId, source: roofData.name, attempt: ctx.attempt }, 'measure-roof: measured');
    if (deps.onMeasured) {
      await deps.onMeasured(requestId).catch((err: unknown) => {
        deps.log?.warn({ requestId, err: String(err) }, 'measure-roof: follow-up failed');
      });
    }
  };
}

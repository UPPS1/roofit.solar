// The measure-roof job (BE-4.2). Replaced by the real LOD2 pipeline in BE-6.1; the state handling
// and the error mapping below stay.
import type { MeasurementError } from '@roofit/contracts';
import type { Db } from '../db';
import { createRoofRequestRepo } from '../modules/roof-requests/repo';
import { transition } from '../modules/roof-requests/state';
import type { RoofDataProvider } from '../providers/roof-data/types';

export const MEASURE_ROOF_JOB = 'measure-roof';
export type MeasureRoofJob = { requestId: string };

export type MeasureRoofDeps = {
  db: Db;
  roofData: RoofDataProvider;
  log?: { info: (o: object, m: string) => void; warn: (o: object, m: string) => void };
  now?: () => Date;
};

/**
 * queued → measuring → measured | needs_manual_review | failed.
 * A request that is not queued is skipped, so a redelivered job cannot measure twice.
 */
export function createMeasureRoofHandler(deps: MeasureRoofDeps) {
  const { db, roofData } = deps;
  const now = deps.now ?? (() => new Date());

  return async function measureRoof({ requestId }: MeasureRoofJob): Promise<void> {
    const repo = createRoofRequestRepo(db);
    const request = await repo.findById(requestId);
    if (request === null) {
      deps.log?.warn({ requestId }, 'measure-roof: no such request');
      return;
    }
    if (request.measurementStatus !== 'queued') {
      deps.log?.info({ requestId, status: request.measurementStatus }, 'measure-roof: not queued, skipped');
      return;
    }

    await repo.setStatus(requestId, transition(request.measurementStatus, 'start'));

    const manualReview = async (error: MeasurementError) => {
      await repo.setStatus(requestId, transition('measuring', 'manual_review'), error);
      deps.log?.info({ requestId, code: error.code }, 'measure-roof: needs manual review');
    };

    try {
      // the customer could not find the building on the map (BE-4.1)
      if (request.buildingId === null) {
        await manualReview({
          code: 'CUSTOMER_SKIPPED_BUILDING',
          message: 'Klient ei leidnud hoonet kaardilt, katus mõõdetakse käsitsi.',
        });
        return;
      }

      const data = await roofData.measure(request.buildingId);
      if (data === null) {
        await manualReview({
          code: 'NO_ROOF_DATA',
          message: 'Hoone kohta puuduvad katuse 3D-andmed.',
        });
        return;
      }

      await repo.saveMeasurement(
        requestId,
        { ...data.measurement, measuredAt: data.measurement.measuredAt ?? now().toISOString() },
        data.layout,
      );
      deps.log?.info({ requestId, source: roofData.name }, 'measure-roof: measured');
    } catch (err) {
      // the queue retries; the status only becomes failed when the last attempt has run
      await repo.setStatus(requestId, transition('measuring', 'failed'), {
        code: 'INTERNAL_ERROR',
        message: 'Mõõtmine ebaõnnestus tehnilisel põhjusel.',
      });
      deps.log?.warn({ requestId, err: String(err) }, 'measure-roof: failed');
      throw err;
    }
  };
}

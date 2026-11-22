// Starting and listing AI refinements (AI-1, CC-6). The agent itself runs in the refine-roof job.
import type { RoofRefinement } from '@roofit/contracts';
import type { Config } from '../../config';
import type { Db } from '../../db';
import { ConflictError, NotFoundError } from '../../errors';
import { AGENT_MODEL } from '../../ai/refiner/agent-config';
import { REFINE_ROOF_JOB, type RefineRoofJob } from '../../jobs/refine-roof';
import type { Queue } from '../../jobs/queue';
import { createRoofRequestRepo } from '../roof-requests/repo';
import { toRefinement } from './mapper';
import { createRefinementRepo } from './repo';

export function createRefinementService(db: Db, opts: { queue: Queue; ai: Config['ai'] }) {
  const requests = createRoofRequestRepo(db);
  const refinements = createRefinementRepo(db);

  return {
    async list(requestId: string): Promise<RoofRefinement[]> {
      const request = await requests.findById(requestId);
      if (request === null) throw new NotFoundError('Päringut ei leitud');
      return (await refinements.listByRequest(requestId)).map(toRefinement);
    },

    /** Queues a refinement of the request's newest measurement. */
    async start(requestId: string): Promise<RoofRefinement> {
      const request = await requests.findById(requestId);
      if (request === null) throw new NotFoundError('Päringut ei leitud');
      if (opts.ai === null) {
        throw new ConflictError('AI-agent pole seadistatud (AI_REFINEMENT=off)', 'AI_DISABLED');
      }
      const measurement = request.measurements?.[0];
      if (
        measurement === undefined ||
        request.measurementStatus === 'queued' ||
        request.measurementStatus === 'measuring'
      ) {
        throw new ConflictError('Päringul pole valmis mõõtmist', 'NO_MEASUREMENT');
      }
      if ((await refinements.findActive(requestId)) !== null) {
        throw new ConflictError('AI-täpsustus juba käib', 'REFINEMENT_RUNNING');
      }
      const row = await refinements.create({ requestId, measurementId: measurement.id, model: AGENT_MODEL });
      await opts.queue.publish<RefineRoofJob>(REFINE_ROOF_JOB, { refinementId: row.id });
      return toRefinement(row);
    },
  };
}

export type RefinementService = ReturnType<typeof createRefinementService>;

/**
 * measure-roof follow-up for AI_REFINEMENT=auto: queue a refinement of the new measurement.
 * A refinement that is already running is fine (nothing to do).
 */
export function autoRefine(
  db: Db,
  opts: { queue: Queue; ai: NonNullable<Config['ai']> },
  log?: { info: (o: object, m: string) => void },
): (requestId: string) => Promise<void> {
  const service = createRefinementService(db, opts);
  return async (requestId) => {
    try {
      const r = await service.start(requestId);
      log?.info({ requestId, refinementId: r.id }, 'refine-roof: queued after measurement');
    } catch (err) {
      if (err instanceof ConflictError && err.code === 'REFINEMENT_RUNNING') return;
      throw err;
    }
  };
}

/**
 * AI_REFINEMENT=auto after the customer added photos (CC-7): queue a refinement that sees them.
 * Nothing to do when the measurement is not ready yet (the refinement after measuring sees the photos),
 * or when a refinement is queued (it picks the photos when it starts). A running one misses them, so
 * the refine-roof job starts another when it ends (`afterRun`).
 */
export function autoRefineForPhotos(
  db: Db,
  opts: { queue: Queue; ai: NonNullable<Config['ai']> },
  log?: { info: (o: object, m: string) => void },
): (requestId: string) => Promise<void> {
  const service = createRefinementService(db, opts);
  return async (requestId) => {
    try {
      const r = await service.start(requestId);
      log?.info({ requestId, refinementId: r.id }, 'refine-roof: queued after customer photos');
    } catch (err) {
      if (err instanceof ConflictError && ['REFINEMENT_RUNNING', 'NO_MEASUREMENT'].includes(err.code)) return;
      throw err;
    }
  };
}

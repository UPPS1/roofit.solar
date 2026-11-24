// The find-oblique job (roadmap A1.1): right after a request is measured, find the Maa- ja Ruumiamet
// oblique photos of its walls and the house crops (A1, AI-1.2), so they are there for the admin and
// for the AI refiner, whether or not the AI runs.
//
// measure-roof → find-oblique → (AI_REFINEMENT=auto) refine-roof. The refinement waits for the photos
// instead of racing the job for them; it is queued even when Fotoladu fails, it then goes without.
import type { Db } from '../db';
import { ConflictError, NotFoundError } from '../errors';
import { findObliquePhotos } from '../oblique/find';
import { ObliqueError, type ObliqueClient } from '../providers/oblique';
import type { PhotoStorage } from '../storage/photo-storage';
import { SINGLE_ATTEMPT, type JobContext } from './queue';

export const FIND_OBLIQUE_JOB = 'find-oblique';
/** `force`: ask Fotoladu again even when the stored result is younger than 30 days (staff, CC-11). */
export type FindObliqueJob = { requestId: string; force?: boolean };

export type FindObliqueDeps = {
  db: Db;
  client: ObliqueClient;
  storage: PhotoStorage;
  retentionMonths: number;
  log?: { info: (o: object, m: string) => void; warn: (o: object, m: string) => void };
  now?: () => Date;
  /** Called once the job is done with the request, found or not (AI_REFINEMENT=auto: refine). */
  onDone?: (requestId: string) => Promise<void>;
};

export function createFindObliqueHandler(deps: FindObliqueDeps) {
  return async function findObliqueJob(
    { requestId, force }: FindObliqueJob,
    ctx: JobContext = SINGLE_ATTEMPT,
  ): Promise<void> {
    try {
      const summary = await findObliquePhotos(
        {
          db: deps.db,
          client: deps.client,
          storage: deps.storage,
          retentionMonths: deps.retentionMonths,
          now: deps.now,
          log: deps.log,
        },
        requestId,
        { force: force === true },
      );
      deps.log?.info(
        {
          requestId,
          cached: summary.cached,
          listed: summary.listed,
          walls: summary.walls.length,
          crops: summary.crops.length,
        },
        'find-oblique: done',
      );
    } catch (err) {
      // Fotoladu did not answer: worth another try later
      if (err instanceof ObliqueError && err.code === 'OBLIQUE_UNAVAILABLE' && !ctx.lastAttempt) throw err;
      const expected =
        err instanceof ObliqueError || err instanceof ConflictError || err instanceof NotFoundError;
      if (!expected && !ctx.lastAttempt) throw err;
      deps.log?.warn({ requestId, err: String(err) }, 'find-oblique: no oblique photos');
    }
    if (deps.onDone) {
      await deps.onDone(requestId).catch((err: unknown) => {
        deps.log?.warn({ requestId, err: String(err) }, 'find-oblique: follow-up failed');
      });
    }
  };
}

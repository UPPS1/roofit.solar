// AI reviews on the building step, before a request exists (CC-8). Public, so every start is guarded:
// a running review, or one completed in the last 30 days, is returned instead of a new one (each
// review costs up to AI_BUDGET_CENTS), and the starts per day in total are capped
// (AI_PUBLIC_DAILY_LIMIT). The per-IP rate limit lives in the route.
import type { RoofRefinement } from '@roofit/contracts';
import type { Config } from '../../config';
import type { Db } from '../../db';
import { ConflictError } from '../../errors';
import { AGENT_MODEL } from '../../ai/refiner/agent-config';
import { REFINE_ROOF_JOB, type RefineRoofJob } from '../../jobs/refine-roof';
import type { Queue } from '../../jobs/queue';
import type { RoofDataProvider } from '../../providers/roof-data';
import type { PhotoStorage } from '../../storage/photo-storage';
import { createPhotoService, MAX_AGENT_PHOTOS } from '../photos/service';
import { measureBuilding } from '../buildings/roof-preview';
import { toRefinement } from './mapper';
import { createRefinementRepo } from './repo';

/** A completed review of the same building is reused for this long. */
export const REUSE_DAYS = 30;

export function createBuildingRefinementService(
  db: Db,
  opts: {
    queue: Queue;
    ai: Config['ai'];
    roofData: RoofDataProvider;
    photoStorage?: PhotoStorage;
    now?: () => Date;
  },
) {
  const refinements = createRefinementRepo(db);
  const photos = opts.photoStorage ? createPhotoService(db, opts.photoStorage, { retentionMonths: 0 }) : null;
  const now = opts.now ?? (() => new Date());

  return {
    async list(buildingId: string): Promise<RoofRefinement[]> {
      return (await refinements.listByBuilding(buildingId)).map(toRefinement);
    },

    /** `photoIds`: building-step photos (CC-9); unknown or other buildings' ids are ignored. */
    async start(buildingId: string, photoIds: string[] = []): Promise<RoofRefinement> {
      if (opts.ai === null) {
        throw new ConflictError('AI-agent pole seadistatud (AI_REFINEMENT=off)', 'AI_DISABLED');
      }
      const reuseSince = new Date(now().getTime() - REUSE_DAYS * 24 * 3600 * 1000);
      // the agent sees the newest MAX_AGENT_PHOTOS photos; only those are stored and compared
      const seen = photos
        ? (await photos.ofBuilding(buildingId, photoIds)).slice(0, MAX_AGENT_PHOTOS).sort()
        : [];
      // a queued or running review older than its time limit was cut off (e.g. a restart): not reused
      const activeSince = new Date(now().getTime() - opts.ai.timeoutMs - 5 * 60_000);
      const reusable = await refinements.findReusableForBuilding(buildingId, reuseSince, seen, activeSince);
      if (reusable !== null) return toRefinement(reusable);

      const dayStart = new Date(now());
      dayStart.setHours(0, 0, 0, 0);
      if ((await refinements.countBuildingSince(dayStart)) >= opts.ai.publicDailyLimit) {
        throw new ConflictError('Tänased AI-ülevaatused on otsas, proovi homme uuesti', 'AI_DAILY_LIMIT');
      }
      // 404 before anything is queued when the building has no roof to review
      await measureBuilding(opts.roofData, buildingId);

      const row = await refinements.create({ buildingId, model: AGENT_MODEL, photoIds: seen });
      await opts.queue.publish<RefineRoofJob>(REFINE_ROOF_JOB, { refinementId: row.id });
      return toRefinement(row);
    },
  };
}

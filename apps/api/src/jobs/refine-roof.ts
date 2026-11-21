// The refine-roof job (AI-1): the AI agent compares a measurement with the orthophoto and the
// suggestions are stored (shadow mode: the measurement and the layout do not change).
//
// queued → running → completed | failed. One attempt only: a second run would cost as much as the
// first, and an employee can start a new refinement from the admin view.
import type { Config } from '../config';
import type { Db } from '../db';
import { buildRefinementContext } from '../ai/refiner/context';
import { refineRoof } from '../ai/refiner/refiner';
import type { SessionsApi } from '../ai/refiner/session';
import { roofModelFor } from '../modules/layouts/roof-model';
import { toProduct } from '../modules/products/mapper';
import { createPhotoService } from '../modules/photos/service';
import { createRefinementRepo } from '../modules/refinements/repo';
import { toLayout, toMeasurement } from '../modules/roof-requests/mapper';
import type { OrthophotoProvider } from '../providers/imagery/orthophoto';
import type { PhotoStorage } from '../storage/photo-storage';
import type { JobContext } from './queue';

export const REFINE_ROOF_JOB = 'refine-roof';
export type RefineRoofJob = { refinementId: string };

export type RefineRoofDeps = {
  db: Db;
  ai: NonNullable<Config['ai']>;
  imagery: OrthophotoProvider;
  sessions: SessionsApi;
  log?: { info: (o: object, m: string) => void; warn: (o: object, m: string) => void };
  now?: () => Date;
  /** Customer photos (CC-7). Without it the agent sees only the orthophoto. */
  photos?: PhotoStorage;
  /**
   * AI_REFINEMENT=auto: called when the customer added photos while the agent was running, so a new
   * refinement can look at them.
   */
  onPhotosMissed?: (requestId: string) => Promise<void>;
};

/** What the employee reads when the agent gave no answer. */
const STOP_MESSAGES: Record<string, string> = {
  budget_reached: 'AI-agendi eelarve sai otsa enne tulemuse esitamist.',
  timeout: 'AI-agent ei jõudnud ettenähtud aja jooksul tulemust esitada.',
  retries_exhausted: 'AI-agendi mudel ei vastanud (korduskatsed ammendatud).',
  refusal: 'AI-agent keeldus ülesandest.',
  end_turn: 'AI-agent lõpetas ilma tulemust esitamata.',
};

export function createRefineRoofHandler(deps: RefineRoofDeps) {
  const { db } = deps;
  const repo = createRefinementRepo(db);
  const now = deps.now ?? (() => new Date());

  return async function refineRoofJob({ refinementId }: RefineRoofJob, _ctx?: JobContext): Promise<void> {
    if (!(await repo.start(refinementId))) {
      deps.log?.info({ refinementId }, 'refine-roof: not queued, skipped');
      return;
    }
    const refinement = (await repo.findById(refinementId))!;
    let sessionId: string | null = null;
    let imagery: string | null = null;
    let photosSelectedAt: Date | null = null;
    try {
      const measurementRow = await db.roofMeasurement.findUnique({ where: { id: refinement.measurementId } });
      if (measurementRow === null) throw new Error('measurement no longer exists');
      const layoutRow = await db.panelLayout.findFirst({
        where: { measurementId: measurementRow.id, isCurrent: true },
        include: { product: true },
      });
      const ctx = await buildRefinementContext(
        {
          measurement: toMeasurement(measurementRow),
          model: roofModelFor(measurementRow),
          layout: layoutRow ? { layout: toLayout(layoutRow), product: toProduct(layoutRow.product) } : null,
        },
        deps.imagery,
      );
      imagery = ctx.imagery;
      // CC-7: the newest customer photos (ids only are stored; the pixels go to the agent)
      const photos = deps.photos
        ? await createPhotoService(db, deps.photos, { retentionMonths: 0, now }).forAgent(
            refinement.requestId,
          )
        : null;
      if (photos && photos.ids.length > 0) await repo.setPhotoIds(refinementId, photos.ids);
      photosSelectedAt = photos?.selectedAt ?? null;
      const result = await refineRoof(
        deps.sessions,
        ctx,
        deps.imagery,
        {
          agentId: deps.ai.agentId,
          environmentId: deps.ai.environmentId,
          budgetCents: deps.ai.budgetCents,
          timeoutMs: deps.ai.timeoutMs,
          // ids only: no address or contact details leave the API
          title: `roof refinement ${refinement.requestId}`,
          metadata: { requestId: refinement.requestId, refinementId },
          log: deps.log,
        },
        photos?.images ?? [],
      );
      sessionId = result.sessionId;
      const run = {
        agentSessionId: result.sessionId,
        imagery,
        costUsd: result.costUsd,
        usage: { stopReason: result.stopReason, zooms: result.zooms, errors: result.errors },
      };
      if (result.submission === null) {
        await repo.fail(
          refinementId,
          STOP_MESSAGES[result.stopReason] ?? `AI-agent lõpetas ilma tulemuseta (${result.stopReason}).`,
          run,
          now(),
        );
        deps.log?.warn(
          { refinementId, sessionId, stopReason: result.stopReason },
          'refine-roof: no submission',
        );
        return;
      }
      await repo.complete(refinementId, result.submission, run, now());
      deps.log?.info(
        {
          refinementId,
          sessionId,
          obstacles: result.submission.obstacles.length,
          findings: result.submission.facetFindings.length,
          costUsd: result.costUsd,
        },
        'refine-roof: completed',
      );
    } catch (err) {
      deps.log?.warn({ refinementId, sessionId, err: String(err) }, 'refine-roof: failed');
      await repo.fail(
        refinementId,
        `AI-täpsustus ebaõnnestus: ${String(err)}`,
        { agentSessionId: sessionId, imagery },
        now(),
      );
    }

    // photos that arrived while the agent was running: let a new refinement look at them
    if (deps.photos && deps.onPhotosMissed && photosSelectedAt !== null) {
      const missed = await createPhotoService(db, deps.photos, { retentionMonths: 0 })
        .countUploadedAfter(refinement.requestId, photosSelectedAt)
        .catch(() => 0);
      if (missed > 0) {
        await deps.onPhotosMissed(refinement.requestId).catch((err: unknown) => {
          deps.log?.warn({ refinementId, err: String(err) }, 'refine-roof: follow-up for new photos failed');
        });
      }
    }
  };
}

// The refine-roof job (AI-1): the AI agent compares a measurement with the orthophoto and the
// suggestions are stored (shadow mode: the measurement and the layout do not change).
//
// queued → running → completed | failed. One attempt only: a second run would cost as much as the
// first, and an employee can start a new refinement from the admin view.
import { randomUUID } from 'node:crypto';
import type { Config } from '../config';
import type { Db } from '../db';
import { buildRefinementContext } from '../ai/refiner/context';
import { refineRoof } from '../ai/refiner/refiner';
import type { SessionsApi } from '../ai/refiner/session';
import { roofModelFor } from '../modules/layouts/roof-model';
import { toProduct } from '../modules/products/mapper';
import { createPhotoService, type AgentPhotos } from '../modules/photos/service';
import { createRefinementRepo } from '../modules/refinements/repo';
import { toLayout, toMeasurement } from '../modules/roof-requests/mapper';
import type { OrthophotoProvider } from '../providers/imagery/orthophoto';
import type { RoofDataProvider } from '../providers/roof-data';
import { measureBuilding, roofModelOf } from '../modules/buildings/roof-preview';
import { createProductRepo } from '../modules/products/repo';
import type { RefinementInput } from '../ai/refiner/context';
import type { PhotoStorage } from '../storage/photo-storage';
import { obliqueForAgent, type AgentObliquePhotos } from '../oblique/agent';
import { findObliquePhotos } from '../oblique/find';
import type { ObliqueClient } from '../providers/oblique';
import type { JobContext } from './queue';

export const REFINE_ROOF_JOB = 'refine-roof';
export type RefineRoofJob = { refinementId: string };

export type RefineRoofDeps = {
  db: Db;
  ai: NonNullable<Config['ai']>;
  imagery: OrthophotoProvider;
  sessions: SessionsApi;
  /** CC-8: measures a building-step review (no stored measurement). */
  roofData?: RoofDataProvider;
  log?: { info: (o: object, m: string) => void; warn: (o: object, m: string) => void };
  now?: () => Date;
  /** Customer photos (CC-7). Without it the agent sees only the orthophoto. */
  photos?: PhotoStorage;
  /**
   * AI_REFINEMENT=auto: called when the customer added photos while the agent was running, so a new
   * refinement can look at them.
   */
  onPhotosMissed?: (requestId: string) => Promise<void>;
  /**
   * AI-1.2 (OBLIQUE_PHOTOS=1): Maa- ja Ruumiamet oblique photos. The request's photos are found (or
   * reused, A1) and the house crops go to the agent. Needs `photos` (the crops are stored there).
   * Fotoladu being down or changed only leaves them out.
   */
  oblique?: { client: ObliqueClient; retentionMonths: number };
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

  /** What the agent reviews: the stored measurement, or for a building-step review (CC-8) a fresh one. */
  async function inputOf(refinement: {
    measurementId: string | null;
    buildingId: string | null;
  }): Promise<RefinementInput> {
    if (refinement.measurementId !== null) {
      const measurementRow = await db.roofMeasurement.findUnique({ where: { id: refinement.measurementId } });
      if (measurementRow === null) throw new Error('measurement no longer exists');
      const layoutRow = await db.panelLayout.findFirst({
        where: { measurementId: measurementRow.id, isCurrent: true },
        include: { product: true },
      });
      return {
        measurement: toMeasurement(measurementRow),
        model: await roofModelFor(measurementRow, db),
        layout: layoutRow ? { layout: toLayout(layoutRow), product: toProduct(layoutRow.product) } : null,
      };
    }
    if (refinement.buildingId === null || deps.roofData === undefined) {
      throw new Error('refinement has neither a measurement nor a building');
    }
    const data = await measureBuilding(deps.roofData, refinement.buildingId);
    const at = now().toISOString();
    const product = data.layout ? await createProductRepo(db).findById(data.layout.productId) : null;
    return {
      measurement: { ...data.measurement, id: randomUUID(), measuredAt: data.measurement.measuredAt ?? at },
      model: await roofModelOf(db, data, at.slice(0, 10)),
      layout:
        data.layout && product
          ? { layout: { ...data.layout, id: randomUUID(), createdAt: at }, product: toProduct(product) }
          : null,
    };
  }

  /** AI-1.2: house crops of the request's oblique photos; null when off, none or Fotoladu failed. */
  async function obliqueFor(requestId: string | null): Promise<AgentObliquePhotos | null> {
    if (!deps.oblique || !deps.photos || requestId === null) return null;
    try {
      await findObliquePhotos(
        {
          db,
          client: deps.oblique.client,
          storage: deps.photos,
          retentionMonths: deps.oblique.retentionMonths,
          now,
          log: deps.log,
        },
        requestId,
      );
      const found = await obliqueForAgent(db, deps.photos, requestId);
      return found.images.length > 0 ? found : null;
    } catch (err) {
      deps.log?.warn({ requestId, err: String(err) }, 'refine-roof: no oblique photos');
      return null;
    }
  }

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
      const ctx = await buildRefinementContext(await inputOf(refinement), deps.imagery);
      imagery = ctx.imagery;
      // CC-7 (AI-2): the newest customer photos (ids only are stored; the pixels go to the agent).
      // A building-step review (CC-8) sees the photos chosen when it was started (CC-9).
      const photoService = deps.photos
        ? createPhotoService(db, deps.photos, { retentionMonths: 0, now })
        : null;
      let photos: AgentPhotos | null = null;
      if (photoService && refinement.requestId) {
        const selected = await photoService.forAgent(refinement.requestId);
        photos = selected;
        photosSelectedAt = selected.selectedAt;
        if (selected.ids.length > 0) await repo.setPhotoIds(refinementId, selected.ids);
      } else if (photoService && refinement.photoIds.length > 0) {
        photos = await photoService.imagesFor(refinement.photoIds);
      }
      const oblique = await obliqueFor(refinement.requestId);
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
          title: `roof refinement ${refinement.requestId ?? refinement.buildingId}`,
          metadata: refinement.requestId
            ? { requestId: refinement.requestId, refinementId }
            : { buildingId: refinement.buildingId ?? '', refinementId },
          log: deps.log,
        },
        photos?.images ?? [],
        photos?.notes ?? [],
        oblique ?? undefined,
      );
      sessionId = result.sessionId;
      const run = {
        agentSessionId: result.sessionId,
        imagery,
        costUsd: result.costUsd,
        usage: {
          stopReason: result.stopReason,
          zooms: result.zooms,
          errors: result.errors,
          ...(oblique ? { obliquePhotos: oblique.sourceIds } : {}),
        },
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
    const requestId = refinement.requestId;
    if (deps.photos && deps.onPhotosMissed && photosSelectedAt !== null && requestId !== null) {
      const missed = await createPhotoService(db, deps.photos, { retentionMonths: 0 })
        .countUploadedAfter(requestId, photosSelectedAt)
        .catch(() => 0);
      if (missed > 0) {
        await deps.onPhotosMissed(requestId).catch((err: unknown) => {
          deps.log?.warn({ refinementId, err: String(err) }, 'refine-roof: follow-up for new photos failed');
        });
      }
    }
  };
}

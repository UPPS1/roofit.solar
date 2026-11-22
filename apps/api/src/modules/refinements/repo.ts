// Database access for AI refinements (AI-1, CC-6).
import type {
  FacetFinding,
  PanelLayout,
  RefinementLayoutImpact,
  RefinementObstacle,
} from '@roofit/contracts';
import type { Prisma } from '../../generated/prisma/client';
import type { Db } from '../../db';

export type RefinementOutcome = {
  summary: string;
  confidence: number;
  obstacles: RefinementObstacle[];
  facetFindings: FacetFinding[];
  layoutImpact: RefinementLayoutImpact | null;
  /** CC-9: the layout with the agent's obstacles. */
  refinedLayout?: Omit<PanelLayout, 'id' | 'createdAt'> | null;
};

export type RefinementRunInfo = {
  agentSessionId: string | null;
  imagery: string | null;
  costUsd: number | null;
  usage: Prisma.InputJsonValue;
};

export function createRefinementRepo(db: Db) {
  return {
    create(
      input:
        | { requestId: string; measurementId: string; model: string }
        | { buildingId: string; model: string; photoIds?: string[] },
    ) {
      return db.roofRefinement.create({ data: input });
    },

    /** CC-8: reviews of a building on the building step, newest first. */
    listByBuilding(buildingId: string) {
      return db.roofRefinement.findMany({
        where: { buildingId, requestId: null },
        orderBy: { createdAt: 'desc' },
      });
    },

    /** CC-8: a running review, or one completed since `since`, that a new start reuses. */
    findReusableForBuilding(buildingId: string, since: Date, photoIds: string[] = [], activeSince = since) {
      return db.roofRefinement.findFirst({
        where: {
          buildingId,
          requestId: null,
          // CC-9: only a review that saw the same photos (ids are stored sorted)
          photoIds: { equals: [...photoIds].sort() },
          OR: [
            { status: { in: ['queued', 'running'] }, createdAt: { gte: activeSince } },
            { status: 'completed', createdAt: { gte: since } },
          ],
        },
        orderBy: { createdAt: 'desc' },
      });
    },

    /** CC-8: building-step reviews started since `since` (the public daily limit). */
    countBuildingSince(since: Date) {
      return db.roofRefinement.count({
        where: { requestId: null, buildingId: { not: null }, createdAt: { gte: since } },
      });
    },

    findById(id: string) {
      return db.roofRefinement.findUnique({ where: { id } });
    },

    /** Newest first. */
    listByRequest(requestId: string) {
      return db.roofRefinement.findMany({ where: { requestId }, orderBy: { createdAt: 'desc' } });
    },

    findActive(requestId: string) {
      return db.roofRefinement.findFirst({
        where: { requestId, status: { in: ['queued', 'running'] } },
      });
    },

    /** The customer photos the agent is shown (CC-8), newest first. */
    setPhotoIds(id: string, photoIds: string[]) {
      return db.roofRefinement.update({ where: { id }, data: { photoIds } });
    },

    /** queued → running. False when the refinement was not queued (a redelivered job). */
    async start(id: string): Promise<boolean> {
      const { count } = await db.roofRefinement.updateMany({
        where: { id, status: 'queued' },
        data: { status: 'running' },
      });
      return count === 1;
    },

    complete(id: string, outcome: RefinementOutcome, run: RefinementRunInfo, finishedAt: Date) {
      return db.roofRefinement.update({
        where: { id },
        data: {
          status: 'completed',
          summary: outcome.summary,
          confidence: outcome.confidence,
          obstacles: outcome.obstacles as unknown as Prisma.InputJsonValue,
          facetFindings: outcome.facetFindings as unknown as Prisma.InputJsonValue,
          layoutImpact: (outcome.layoutImpact ?? undefined) as Prisma.InputJsonValue | undefined,
          refinedLayout: (outcome.refinedLayout ?? undefined) as Prisma.InputJsonValue | undefined,
          ...run,
          error: null,
          finishedAt,
        },
      });
    },

    fail(id: string, error: string, run: Partial<RefinementRunInfo>, finishedAt: Date) {
      return db.roofRefinement.update({
        where: { id },
        data: { status: 'failed', error: error.slice(0, 1000), ...run, finishedAt },
      });
    },
  };
}

export type RefinementRepo = ReturnType<typeof createRefinementRepo>;

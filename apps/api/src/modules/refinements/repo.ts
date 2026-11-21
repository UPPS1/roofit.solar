// Database access for AI refinements (AI-1, CC-6).
import type { FacetFinding, RefinementLayoutImpact, RefinementObstacle } from '@roofit/contracts';
import type { Prisma } from '../../generated/prisma/client';
import type { Db } from '../../db';

export type RefinementOutcome = {
  summary: string;
  confidence: number;
  obstacles: RefinementObstacle[];
  facetFindings: FacetFinding[];
  layoutImpact: RefinementLayoutImpact | null;
};

export type RefinementRunInfo = {
  agentSessionId: string | null;
  imagery: string | null;
  costUsd: number | null;
  usage: Prisma.InputJsonValue;
};

export function createRefinementRepo(db: Db) {
  return {
    create(input: { requestId: string; measurementId: string; model: string }) {
      return db.roofRefinement.create({ data: input });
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

    /** The customer photos the agent is shown (CC-7), newest first. */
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

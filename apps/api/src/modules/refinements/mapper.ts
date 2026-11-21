// RoofRefinement row → contract `RoofRefinement` (CC-6).
import type { RoofRefinement as RoofRefinementDto } from '@roofit/contracts';
import type { RoofRefinement } from '../../generated/prisma/client';

export function toRefinement(r: RoofRefinement): RoofRefinementDto {
  return {
    id: r.id,
    // a building-step review (CC-8) has no stored measurement: its own id stands in
    measurementId: r.measurementId ?? r.id,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    finishedAt: r.finishedAt?.toISOString() ?? null,
    model: r.model,
    imagery: r.imagery,
    summary: r.summary,
    confidence: r.confidence,
    obstacles: r.obstacles as RoofRefinementDto['obstacles'],
    facetFindings: r.facetFindings as RoofRefinementDto['facetFindings'],
    layoutImpact: (r.layoutImpact ?? null) as RoofRefinementDto['layoutImpact'],
    costUsd: r.costUsd,
    error: r.error,
    // CC-9: the AI-corrected layout; ids for the contract (it is not stored as its own row)
    refinedLayout: r.refinedLayout
      ? ({
          ...(r.refinedLayout as object),
          id: r.id,
          createdAt: (r.finishedAt ?? r.createdAt).toISOString(),
        } as RoofRefinementDto['refinedLayout'])
      : null,
    // CC-8: only when the agent saw customer photos
    ...(r.photoIds.length > 0 ? { photoIds: r.photoIds } : {}),
  };
}

// Building candidates from the imported LOD2 models (BE-6.1; the real source of BE-3.3, ADR 0001).
import { toLocal } from '@roofit/roof-geometry';
import type { Db } from '../../db';
import { createLod2Repo } from '../../lod2/repo';
import { containsPoint, distanceToPolygonM } from './geo';
import type { BuildingProvider } from './types';

/** Extra search margin around the radius: the distance from a footprint's centre to its edge. */
const CENTRE_MARGIN_M = 250;
/** The map shows a handful of buildings; more is noise. */
const MAX_CANDIDATES = 20;

export function createLod2BuildingProvider(db: Db): BuildingProvider {
  const repo = createLod2Repo(db);
  return {
    name: 'lod2',
    async near(lat, lng, radiusM) {
      const p = toLocal([lng, lat]);
      const rows = await repo.findNear(p.x, p.y, radiusM + CENTRE_MARGIN_M);
      return rows
        .map((b) => ({
          id: b.id,
          footprint: b.footprint,
          areaM2: b.areaM2,
          distanceM: distanceToPolygonM(lat, lng, b.footprint),
          containsAddressPoint: containsPoint(lat, lng, b.footprint),
        }))
        .filter((b) => b.distanceM <= radiusM)
        .sort((a, b) => a.distanceM - b.distanceM)
        .slice(0, MAX_CANDIDATES);
    },
  };
}

// Recompute a request's panel layout with the admin's parameters (BE-6.3).
import type { LayoutParams, PanelLayout } from '@roofit/contracts';
import { layoutPanels } from '@roofit/roof-geometry';
import { Prisma, type Db } from '../../db';
import { ConflictError, NotFoundError, ValidationError } from '../../errors';
import { withProduction, type ProductionEstimator } from '../../providers/production';
import { toProduct } from '../products/mapper';
import { createProductRepo } from '../products/repo';
import { toLayout, toMeasurement } from '../roof-requests/mapper';
import { createRoofRequestRepo } from '../roof-requests/repo';
import { roofModelFor } from './roof-model';

/** Centre of the building footprint (mean of the ring's positions), for the production estimate. */
export function footprintCentre(footprint: { coordinates: number[][][] }): { lat: number; lng: number } {
  const ring = (footprint.coordinates[0] ?? []).slice(0, -1);
  const lng = ring.reduce((s, p) => s + p[0]!, 0) / ring.length;
  const lat = ring.reduce((s, p) => s + p[1]!, 0) / ring.length;
  return { lat, lng };
}

export function createLayoutService(db: Db, opts: { production: ProductionEstimator }) {
  const requests = createRoofRequestRepo(db);
  const products = createProductRepo(db);

  return {
    async recompute(requestId: string, params: LayoutParams): Promise<PanelLayout> {
      const request = await requests.findById(requestId);
      if (request === null) throw new NotFoundError('Päringut ei leitud');
      if (request.measurementStatus === 'queued' || request.measurementStatus === 'measuring') {
        throw new ConflictError(
          'Katust mõõdetakse: paigutuse saab arvutada pärast mõõtmist',
          'MEASUREMENT_RUNNING',
        );
      }
      const stored = request.measurements?.[0];
      if (stored === undefined) {
        throw new ConflictError('Päringul pole mõõtmist: paigutust ei saa arvutada', 'NO_MEASUREMENT');
      }

      const product = await products.findById(params.productId);
      if (product === null || !product.active) {
        throw new ValidationError([{ field: 'productId', message: 'tundmatu või mitteaktiivne toode' }]);
      }
      const measurement = toMeasurement(stored);
      const facetIds = new Set(measurement.facets.map((f) => f.id));
      const unknown = (params.includeFacetIds ?? []).filter((id) => !facetIds.has(id));
      if (unknown.length > 0) {
        throw new ValidationError([
          { field: 'includeFacetIds', message: `tundmatu tahk: ${unknown.join(', ')}` },
        ]);
      }

      const layout = await withProduction(
        layoutPanels(await roofModelFor(stored, db), toProduct(product), {
          setbacks: params.setbacks,
          mounting: params.mounting,
          includeFacetIds: params.includeFacetIds,
          minFacetAreaM2: params.minFacetAreaM2,
        }),
        measurement.facets,
        footprintCentre(measurement.building.footprint),
        opts.production,
      );

      try {
        return toLayout(await requests.saveLayout(requestId, stored.id, layout));
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          throw new ConflictError(
            'Paigutust arvutatakse samal ajal uuesti: proovi uuesti',
            'LAYOUT_CONFLICT',
          );
        }
        throw e;
      }
    },
  };
}

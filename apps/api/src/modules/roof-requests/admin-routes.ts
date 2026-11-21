// Staff endpoints for one roof request (BE-7.3):
//   GET   /v1/admin/roof-requests/{requestId} — full detail with the newest measurement and the current layout
//   PATCH /v1/admin/roof-requests/{requestId} — sales status and internal notes, records who edited
// The contract plugin attaches `requireStaff` (cookieAuth + 401 in the contract) and validates the
// body (UpdateRoofRequest: at least one field, enum, notes ≤ 5000) → 422 before the handler runs.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { UpdateRoofRequest } from '@roofit/contracts';
import { NotFoundError } from '../../errors';
import { toDetail } from './mapper';
import { createRoofRequestRepo } from './repo';

export async function adminRoofRequestRoutes(app: FastifyInstance) {
  const repo = createRoofRequestRepo(app.db);

  app.operation('getRoofRequest', async (req: FastifyRequest) => {
    const { requestId } = req.params as { requestId: string };
    const row = await repo.findById(requestId);
    if (row === null) throw new NotFoundError('No such request');
    return toDetail(row);
  });

  app.operation('updateRoofRequest', async (req: FastifyRequest) => {
    const { requestId } = req.params as { requestId: string };
    const body = req.body as UpdateRoofRequest;
    // requireStaff ran first, so the staff user is set
    const row = await repo.updateAdmin(
      requestId,
      { salesStatus: body.salesStatus, internalNotes: body.internalNotes },
      req.staff!.id,
    );
    if (row === null) throw new NotFoundError('No such request');
    return toDetail(row);
  });
}

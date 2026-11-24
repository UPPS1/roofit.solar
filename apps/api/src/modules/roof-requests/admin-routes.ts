// Staff endpoints for one roof request (BE-7.3):
//   GET   /v1/admin/roof-requests/{requestId} — full detail with the newest measurement and the current layout
//   PATCH /v1/admin/roof-requests/{requestId} — sales status and internal notes, records who edited
//   POST  /v1/admin/roof-requests/{requestId}/remeasure — measure again with the current roof data and
//         rules (e.g. after a LOD2 update or a new geometry rule); the old measurements stay
// The contract plugin attaches `requireStaff` (cookieAuth + 401 in the contract) and validates the
// body (UpdateRoofRequest: at least one field, enum, notes ≤ 5000) → 422 before the handler runs.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { UpdateRoofRequest } from '@roofit/contracts';
import { ConflictError, NotFoundError } from '../../errors';
import { MEASURE_ROOF_JOB, type MeasureRoofJob } from '../../jobs/measure-roof';
import type { Queue } from '../../jobs/queue';
import { toDetail } from './mapper';
import { createRoofRequestRepo } from './repo';
import { transition } from './state';

export type AdminRoofRequestRoutesOptions = { queue?: Queue };

export async function adminRoofRequestRoutes(app: FastifyInstance, opts: AdminRoofRequestRoutesOptions = {}) {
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

  app.operation('remeasureRoofRequest', async (req: FastifyRequest, reply: FastifyReply) => {
    const { requestId } = req.params as { requestId: string };
    const row = await repo.findById(requestId);
    if (row === null) throw new NotFoundError('No such request');
    if (row.measurementStatus === 'queued' || row.measurementStatus === 'measuring') {
      throw new ConflictError('The roof is being measured already', 'MEASUREMENT_IN_PROGRESS');
    }
    if (!opts.queue) throw new ConflictError('Measuring is not configured', 'QUEUE_UNAVAILABLE');
    await repo.setStatus(requestId, transition(row.measurementStatus, 'remeasure'), null);
    try {
      await opts.queue.publish<MeasureRoofJob>(MEASURE_ROOF_JOB, { requestId });
    } catch (err) {
      // the request keeps its last measurement; staff can try again
      await repo.setStatus(requestId, 'failed', {
        code: 'PROVIDER_ERROR',
        message: 'Mõõtmistööd ei õnnestunud järjekorda lisada.',
      });
      req.log.warn({ requestId, err: String(err) }, 'remeasure: queue publication failed');
      throw new ConflictError('The measurement could not be queued', 'QUEUE_UNAVAILABLE');
    }
    req.log.info({ requestId, by: req.staff?.id }, 'remeasure: queued');
    return reply.status(202).send({ measurementStatus: 'queued' as const });
  });
}

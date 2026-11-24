// CC-11 (A4.1): oblique aerial photos of a request, for staff.
//   GET  /v1/admin/roof-requests/{requestId}/oblique-photos                          — walls + photos
//   POST /v1/admin/roof-requests/{requestId}/oblique-photos                          — search again (202)
//   GET  /v1/admin/roof-requests/{requestId}/oblique-photos/{obliquePhotoId}/crop     — the house crop
//   POST /v1/admin/roof-requests/{requestId}/oblique-photos/{obliquePhotoId}/pose     — admin clicks (PnP)
import type { ObliquePoseCorrection } from '@roofit/contracts';
import type { FastifyInstance } from 'fastify';
import { ConflictError, NotFoundError, ValidationError } from '../../errors';
import { exteriorWalls, type EdgeLike, type FacetLike } from '../../facade/walls';
import { FIND_OBLIQUE_JOB, type FindObliqueJob } from '../../jobs/find-oblique';
import type { Prisma } from '../../db';
import type { StoredCrop } from '../../oblique/find';
import type { PhotoStorage } from '../../storage/photo-storage';
import { correctedPose, toObliquePhoto, toObliqueList, type StoredPoseRow } from './mapper';

export type ObliqueRoutesOptions = { storage: PhotoStorage };

export async function obliqueRoutes(app: FastifyInstance, opts: ObliqueRoutesOptions) {
  /** The request and its newest measurement's facets and edges; 404 when there is no request. */
  async function load(requestId: string) {
    const request = await app.db.roofRequest.findUnique({
      where: { id: requestId },
      include: { measurements: { orderBy: { measuredAt: 'desc' }, take: 1 } },
    });
    if (request === null) throw new NotFoundError('Päringut ei leitud');
    const m = request.measurements[0];
    const facets = (Array.isArray(m?.facets) ? m.facets : []) as FacetLike[];
    const edges = (Array.isArray(m?.edges) ? m.edges : []) as EdgeLike[];
    return { request, facets, edges };
  }

  app.operation('listObliquePhotos', async (req) => {
    const { requestId } = req.params as { requestId: string };
    const { facets, edges } = await load(requestId);
    const rows = await app.db.obliquePhoto.findMany({
      where: { requestId },
      orderBy: [{ takenOn: 'desc' }, { sourceId: 'asc' }],
    });
    return toObliqueList(rows, facets, facets.length > 0 ? exteriorWalls(facets, edges) : []);
  });

  app.operation('refreshObliquePhotos', async (req, reply) => {
    const { requestId } = req.params as { requestId: string };
    const { request } = await load(requestId);
    if (app.config.oblique === null) {
      throw new ConflictError('Kaldaerofotod on välja lülitatud (OBLIQUE_PHOTOS)', 'OBLIQUE_DISABLED');
    }
    if (request.measurementStatus !== 'measured') {
      throw new ConflictError('Päringul pole valmis mõõtmist', 'NO_MEASUREMENT');
    }
    await app.queue.publish<FindObliqueJob>(FIND_OBLIQUE_JOB, { requestId, force: true });
    req.log.info({ requestId }, 'find-oblique: queued by staff');
    return reply.status(202).send();
  });

  app.operation('getObliqueCrop', async (req, reply) => {
    const { requestId, obliquePhotoId } = req.params as { requestId: string; obliquePhotoId: string };
    const row = await app.db.obliquePhoto.findFirst({ where: { id: obliquePhotoId, requestId } });
    const crop = row?.crop as StoredCrop | null | undefined;
    const data = crop ? await opts.storage.get(crop.storageKey) : null;
    if (!data) throw new NotFoundError('Väljalõiget ei leitud');
    return reply
      .header('content-type', 'image/jpeg')
      .header('cache-control', 'private, max-age=3600')
      .header('x-content-type-options', 'nosniff')
      .send(data);
  });

  app.operation('correctObliquePose', async (req) => {
    const { requestId, obliquePhotoId } = req.params as { requestId: string; obliquePhotoId: string };
    const { points } = req.body as ObliquePoseCorrection;
    const { facets } = await load(requestId);
    const row = await app.db.obliquePhoto.findFirst({ where: { id: obliquePhotoId, requestId } });
    if (row === null) throw new NotFoundError('Fotot ei leitud');
    const crop = row.crop as StoredCrop | null;
    const pose = row.pose as StoredPoseRow | null;
    if (!crop || !pose || facets.length === 0) {
      throw new ConflictError('Fotol pole väljalõiget ega asendit', 'NO_CROP');
    }

    const result = correctedPose(pose, crop, facets, points);
    if ('errors' in result) throw new ValidationError(result.errors);
    const corrected = result.pose;
    const updated = await app.db.obliquePhoto.update({
      where: { id: row.id },
      data: { pose: corrected as unknown as Prisma.InputJsonValue },
    });
    req.log.info(
      { requestId, obliquePhotoId, points: points.length, rmsPx: corrected.rmsPx },
      'oblique pose corrected by staff',
    );
    return toObliquePhoto(updated, facets);
  });
}

// Trial: POST reads the request's own photos and returns colours, an eave and wall openings.
// The route is outside OpenAPI on purpose so the public roof view stays unchanged.
import type { FastifyInstance } from 'fastify';
import { ConflictError, NotFoundError, TooManyRequestsError } from '../errors';
import { createRateLimiter } from '../lib/rate-limit';
import { describeCapture, matchWalls } from '../modules/photos/capture';
import { createPhotoService } from '../modules/photos/service';
import { createRoofRequestRepo } from '../modules/roof-requests/repo';
import { readFacade } from './read';
import { loadShelterPhoto } from './shelter';
import { facadeStore } from './store';
import type { FacadeAppearance } from './types';
import { exteriorWalls, type EdgeLike, type FacetLike } from './walls';

const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function facadeRoutes(app: FastifyInstance) {
  const requests = createRoofRequestRepo(app.db);
  const photos = createPhotoService(app.db, app.photoStorage, {
    retentionMonths: app.config.retentionMonths,
  });
  const store = facadeStore(app.config.photoStorageDir);
  const limiter = createRateLimiter({ limit: 8, windowMs: 60 * 60 * 1000 });

  const loadRequest = async (requestId: string, token: string) => {
    if (!REQUEST_ID.test(requestId) || token.length < 20) throw new NotFoundError('No such request');
    const row = await requests.findByIdAndToken(requestId, token);
    if (row === null) throw new NotFoundError('No such request');
    return row;
  };

  app.get('/v1/admin/roof-requests/:requestId/facade', { onRequest: app.requireStaff }, async (req) => {
    const { requestId } = req.params as { requestId: string };
    if (!REQUEST_ID.test(requestId)) throw new NotFoundError('No such request');
    const row = await requests.findById(requestId);
    if (row === null) throw new NotFoundError('No such request');
    const saved = await store.load(requestId);
    if (saved === null) throw new NotFoundError('No facade reading yet', 'NO_FACADE');
    return saved;
  });

  app.get('/v1/roof-requests/:requestId/facade', async (req) => {
    const { requestId } = req.params as { requestId: string };
    const { token } = req.query as { token?: string };
    await loadRequest(requestId, typeof token === 'string' ? token : '');
    const saved = await store.load(requestId);
    if (saved === null) throw new NotFoundError('No facade reading yet', 'NO_FACADE');
    return saved;
  });

  app.post('/v1/roof-requests/:requestId/facade', async (req): Promise<FacadeAppearance> => {
    const { requestId } = req.params as { requestId: string };
    const { token } = req.query as { token?: string };
    const hit = limiter.check(req.ip);
    if (!hit.allowed) throw new TooManyRequestsError(hit.retryAfterSeconds, 'Too many facade reads');

    const row = await loadRequest(requestId, typeof token === 'string' ? token : '');
    const measurement = row.measurements?.[0];
    const facets = measurement?.facets;
    const measuredEdges = measurement?.edges;
    if (!Array.isArray(facets)) throw new ConflictError('The roof is not measured yet', 'NOT_MEASURED');
    const walls = exteriorWalls(
      facets as FacetLike[],
      Array.isArray(measuredEdges) ? (measuredEdges as EdgeLike[]) : [],
    );
    if (walls.length === 0)
      throw new ConflictError('This building has no exterior walls to decorate', 'NO_WALLS');

    const { images, captures } = await photos.forAgent(requestId, 8);
    if (images.length === 0) throw new ConflictError('Upload facade photos first', 'NO_PHOTOS');

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new ConflictError('Facade reading is not configured', 'AI_DISABLED');

    const shelterPhoto = await loadShelterPhoto(measurement as Parameters<typeof loadShelterPhoto>[0]);
    req.log.info(
      { requestId, photos: images.length, walls: walls.length, orthophoto: shelterPhoto !== null },
      'facade read',
    );
    const appearance = await readFacade({
      apiKey,
      images,
      walls,
      // CC-10: which walls each photo shows, from the customer's photo guide
      photoWalls: captures.map((c) => matchWalls(c, walls)),
      photoNotes: captures.map(describeCapture),
      ...(shelterPhoto
        ? {
            orthophoto: {
              jpeg: shelterPhoto.jpeg,
              widthPx: shelterPhoto.frame.widthPx,
              heightPx: shelterPhoto.frame.heightPx,
            },
            context: {
              imageSizes: [],
              orthophoto: { frame: shelterPhoto.frame, facetRings: shelterPhoto.facetRings },
            },
          }
        : {}),
    });
    await store.save(requestId, appearance);
    return appearance;
  });
}

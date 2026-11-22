// Public read of one saved house: the facade the 3D view draws, and the photos already stored for it.
// Outside OpenAPI on purpose, same as the per-request facade route.
import type { FastifyInstance } from 'fastify';
import { NotFoundError, TooManyRequestsError } from '../errors';
import { createRateLimiter } from '../lib/rate-limit';
import { knownAppearance, knownPhotoBytes, knownPhotos } from './known-building';

const PHOTO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function knownBuildingRoutes(app: FastifyInstance) {
  const limiter = createRateLimiter({ limit: 60, windowMs: 60_000 });

  const check = (ip: string) => {
    const rate = limiter.check(ip);
    if (!rate.allowed) throw new TooManyRequestsError(rate.retryAfterSeconds, 'Too many building reads');
  };

  const housePhotos = (buildingId: string) => {
    const facade = knownAppearance(buildingId);
    if (facade === null) return null;
    return { facade, photos: knownPhotos(buildingId) };
  };

  app.get('/v1/buildings/:buildingId/known-appearance', async (req) => {
    check(req.ip);
    const { buildingId } = req.params as { buildingId: string };
    const house = housePhotos(buildingId);
    if (house === null) throw new NotFoundError('No saved appearance for this building');
    return {
      facade: house.facade,
      photos: house.photos.map((photo) => ({
        id: photo.id,
        widthPx: photo.widthPx,
        heightPx: photo.heightPx,
      })),
    };
  });

  app.get('/v1/buildings/:buildingId/known-appearance/photos/:photoId', async (req, reply) => {
    check(req.ip);
    const { buildingId, photoId } = req.params as { buildingId: string; photoId: string };
    if (!PHOTO_ID.test(photoId)) throw new NotFoundError('Photo not found');
    const data = await knownPhotoBytes(buildingId, photoId);
    if (data === null) throw new NotFoundError('Photo not found');
    return reply
      .header('content-type', 'image/jpeg')
      .header('cache-control', 'private, max-age=3600')
      .header('x-content-type-options', 'nosniff')
      .send(data);
  });
}

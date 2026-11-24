// Facade reading (CC-12): POST reads the request's own photos (and, A3, the oblique house crops) and
// returns colours, an eave and wall openings; GET returns the saved reading. Contract operations.
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { ConflictError, NotFoundError, TooManyRequestsError } from '../errors';
import { createRateLimiter } from '../lib/rate-limit';
import { describeCapture, matchWalls } from '../modules/photos/capture';
import { createPhotoService } from '../modules/photos/service';
import { createRoofRequestRepo } from '../modules/roof-requests/repo';
import { obliqueFacadeImages } from '../oblique/facade';
import { loadGroundPoints } from '../lidar/ground-points';
import { withGround } from './ground';
import { readFacade } from './read';
import { regularizeFacade } from './regularize';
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

  // CC-12: the routes are contract operations (staff ones are secured by the contract's cookieAuth)
  app.operation('getFacade', async (req) => {
    const { requestId } = req.params as { requestId: string };
    if (!REQUEST_ID.test(requestId)) throw new NotFoundError('No such request');
    const row = await requests.findById(requestId);
    if (row === null) throw new NotFoundError('No such request');
    const saved = await store.load(requestId);
    if (saved === null) throw new NotFoundError('No facade reading yet', 'NO_FACADE');
    return saved;
  });

  app.operation('getFacadePublic', async (req) => {
    const { requestId } = req.params as { requestId: string };
    const { token } = req.query as { token?: string };
    await loadRequest(requestId, typeof token === 'string' ? token : '');
    const saved = await store.load(requestId);
    if (saved === null) throw new NotFoundError('No facade reading yet', 'NO_FACADE');
    return saved;
  });

  /**
   * Reads the facade of a request from the customer's photos and (A3) the oblique house crops, and
   * stores it. Either is enough; with neither there is nothing to read.
   */
  async function readAndSave(
    requestId: string,
    row: Awaited<ReturnType<typeof requests.findById>> & object,
    log: FastifyBaseLogger,
  ): Promise<FacadeAppearance> {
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
    // A3: the oblique house crops after the customer's photos, with the wall corners from the pose
    const oblique = await obliqueFacadeImages(app.db, app.photoStorage, requestId, walls);
    if (images.length === 0 && oblique.length === 0) {
      throw new ConflictError('Upload facade photos first', 'NO_PHOTOS');
    }

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new ConflictError('Facade reading is not configured', 'AI_DISABLED');

    const shelterPhoto = await loadShelterPhoto(measurement as Parameters<typeof loadShelterPhoto>[0]);
    log.info(
      {
        requestId,
        photos: images.length,
        oblique: oblique.map((o) => o.sourceId),
        walls: walls.length,
        orthophoto: shelterPhoto !== null,
      },
      'facade read',
    );
    const none = images.map(() => undefined);
    const appearance = await readFacade({
      apiKey,
      images: [...images, ...oblique.map((o) => o.jpeg)],
      walls,
      // CC-10: which walls each photo shows, from the customer's photo guide
      photoWalls: [...captures.map((c) => matchWalls(c, walls)), ...oblique.map(() => [])],
      photoNotes: [...captures.map(describeCapture), ...oblique.map(() => null)],
      imageKinds: [...images.map(() => 'customer' as const), ...oblique.map(() => 'oblique' as const)],
      imageNotes: [...none, ...oblique.map((o) => o.note)],
      knownQuads: [...none, ...oblique.map((o) => o.knownQuads)],
      trustKnown: [...none, ...oblique.map((o) => o.trust)],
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
    // Facade priors: one line for each storey's heads and sills, across the whole house
    let result = regularizeFacade(appearance);
    // CC-15: the ground at each wall from the laser scan, when the building's tile is on disk
    result = await groundFromLaserScan(row.buildingId ?? null, result).catch((err: unknown) => {
      log.warn({ requestId, err: String(err) }, 'facade: no ground heights');
      return result;
    });
    await store.save(requestId, result);
    return result;
  }

  async function groundFromLaserScan(buildingId: string | null, appearance: FacadeAppearance) {
    if (buildingId === null) return appearance;
    const lod2 = await app.db.lod2Building.findUnique({
      where: { id: buildingId },
      select: { cityGml: true, centerX: true, centerY: true, alsYear: true },
    });
    if (!lod2?.cityGml) return appearance;
    const points = await loadGroundPoints({
      buildingId,
      cityGml: lod2.cityGml,
      eastM: lod2.centerX,
      northM: lod2.centerY,
      alsYear: lod2.alsYear,
    });
    return points ? withGround(appearance, points) : appearance;
  }

  app.operation('readFacadePublic', async (req): Promise<FacadeAppearance> => {
    const { requestId } = req.params as { requestId: string };
    const { token } = req.query as { token?: string };
    const hit = limiter.check(req.ip);
    if (!hit.allowed) throw new TooManyRequestsError(hit.retryAfterSeconds, 'Too many facade reads');
    const row = await loadRequest(requestId, typeof token === 'string' ? token : '');
    return readAndSave(requestId, row, req.log);
  });

  // A3: staff can read the facade from the oblique photos without the customer's photos
  app.operation('readFacade', async (req): Promise<FacadeAppearance> => {
    const { requestId } = req.params as { requestId: string };
    if (!REQUEST_ID.test(requestId)) throw new NotFoundError('No such request');
    const row = await requests.findById(requestId);
    if (row === null) throw new NotFoundError('No such request');
    return readAndSave(requestId, row, req.log);
  });
}

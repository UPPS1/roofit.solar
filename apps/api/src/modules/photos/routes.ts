// Customer photos (CC-7).
//   POST /v1/roof-requests/{requestId}/photos?token=   — public, multipart, the customer's consent
//   GET  /v1/admin/roof-requests/{requestId}/photos     — staff: the list
//   GET  /v1/admin/roof-requests/{requestId}/photos/{photoId} — staff: the JPEG
import multipart from '@fastify/multipart';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { NotFoundError, TooManyRequestsError, ValidationError, type FieldError } from '../../errors';
import { createRateLimiter } from '../../lib/rate-limit';
import type { PhotoStorage } from '../../storage/photo-storage';
import { createRoofRequestRepo } from '../roof-requests/repo';
import { createRoofDataProvider } from '../../providers/roof-data';
import { measureBuilding } from '../buildings/roof-preview';
import { parseCaptures } from './capture';
import { createPhotoService, MAX_PHOTO_BYTES, MAX_PHOTOS, PhotoTooLargeError } from './service';

/** Upload attempts per IP and hour (wrong tokens count too, so tokens cannot be guessed here). */
const IP_LIMIT = { limit: 10, windowMs: 60 * 60 * 1000 };

/**
 * CC-10: the `captures` JSON, as a file or a plain field. A full guide (10 photos, two wall lines each)
 * is a few kB; anything far above that is not from the guide.
 */
const MAX_CAPTURES_BYTES = 64 * 1024;

const capturesTooLong = () =>
  new ValidationError([{ field: 'captures', message: `at most ${MAX_CAPTURES_BYTES} bytes` }]);

/** @fastify/multipart limit errors → 413 PHOTO_TOO_LARGE. */
const LIMIT_CODES = new Set([
  'FST_REQ_FILE_TOO_LARGE',
  'FST_FILES_LIMIT',
  'FST_PARTS_LIMIT',
  'FST_FIELDS_LIMIT',
]);

export type PhotoRoutesOptions = {
  storage: PhotoStorage;
  /** AI_REFINEMENT=auto: start an AI refinement after an upload. Errors are logged, not returned. */
  onUploaded?: (requestId: string) => Promise<void>;
};

export async function photoRoutes(app: FastifyInstance, opts: PhotoRoutesOptions) {
  // encapsulated: only these routes accept multipart bodies
  await app.register(multipart, {
    limits: {
      fileSize: MAX_PHOTO_BYTES,
      files: MAX_PHOTOS,
      fields: 4,
      fieldSize: MAX_CAPTURES_BYTES, // consent is tiny; captures may come as a plain field
      parts: MAX_PHOTOS + 4,
    },
    throwFileSizeLimit: true,
  });

  const requests = createRoofRequestRepo(app.db);
  const service = createPhotoService(app.db, opts.storage, { retentionMonths: app.config.retentionMonths });
  const ipLimiter = createRateLimiter(IP_LIMIT);

  async function readForm(
    req: FastifyRequest,
  ): Promise<{ consent: boolean; files: Buffer[]; captures: string | undefined }> {
    if (!req.isMultipart()) {
      throw new ValidationError([{ field: '', message: 'expected multipart/form-data' }]);
    }
    let consent = false;
    const files: Buffer[] = [];
    let captures: string | undefined; // CC-10: one JSON part, as a file (Blob) or a plain field
    try {
      for await (const part of req.parts()) {
        if (part.type === 'file') {
          const data = await part.toBuffer();
          // an empty file input sends a part without content
          if (part.fieldname === 'photos' && data.length > 0) files.push(data);
          else if (part.fieldname === 'captures') {
            if (data.length > MAX_CAPTURES_BYTES) throw capturesTooLong();
            captures = data.toString('utf8');
          }
        } else if (part.fieldname === 'consent') {
          consent = part.value === 'true';
        } else if (part.fieldname === 'captures' && typeof part.value === 'string') {
          if (part.valueTruncated) throw capturesTooLong();
          captures = part.value;
        }
      }
    } catch (err) {
      if (LIMIT_CODES.has((err as { code?: string }).code ?? '')) throw new PhotoTooLargeError();
      throw err;
    }
    return { consent, files, captures };
  }

  /** Consent, at least one photo and valid capture info (CC-10), all reported together. */
  function checkForm(form: { consent: boolean; files: Buffer[]; captures: string | undefined }) {
    const errors: FieldError[] = [];
    if (!form.consent)
      errors.push({ field: 'consent', message: 'consent to process the photos is required' });
    if (form.files.length === 0) errors.push({ field: 'photos', message: 'at least one photo is required' });
    let captures: ReturnType<typeof parseCaptures> = [];
    try {
      captures = parseCaptures(form.captures, form.files.length);
    } catch (err) {
      if (!(err instanceof ValidationError)) throw err;
      errors.push(...err.errors);
    }
    if (errors.length > 0) throw new ValidationError(errors);
    return captures;
  }

  app.operation('uploadRoofPhotos', async (req, reply) => {
    const { requestId } = req.params as { requestId: string };
    const { token } = req.query as { token: string };

    const ip = ipLimiter.check(req.ip);
    if (!ip.allowed) throw new TooManyRequestsError(ip.retryAfterSeconds, 'Too many photo uploads');

    // a wrong token and an unknown id are indistinguishable (BE-4.4)
    const request = await requests.findByIdAndToken(requestId, token);
    if (request === null) throw new NotFoundError('No such request');

    const form = await readForm(req);
    const { files } = form;
    const captures = checkForm(form);

    const result = await service.upload(request, files, captures);
    req.log.info(
      { requestId, photos: result.items.length, total: result.photoCount },
      'customer photos stored',
    );

    if (opts.onUploaded) {
      opts.onUploaded(requestId).catch((err: unknown) => {
        req.log.warn({ requestId, err: String(err) }, 'refinement after photo upload failed');
      });
    }
    return reply.status(201).send(result);
  });

  // CC-9: photos on the building step, before a request (public, same limits as uploadRoofPhotos)
  const roofData = createRoofDataProvider(app.config, app.db);
  app.operation('uploadBuildingPhotos', async (req, reply) => {
    const { buildingId } = req.params as { buildingId: string };
    const ip = ipLimiter.check(req.ip);
    if (!ip.allowed) throw new TooManyRequestsError(ip.retryAfterSeconds, 'Too many photo uploads');

    const form = await readForm(req);
    const { files } = form;
    await measureBuilding(roofData, buildingId); // 404 without a roof
    const captures = checkForm(form);

    const result = await service.uploadForBuilding(buildingId, files, captures);
    req.log.info({ buildingId, photos: result.items.length }, 'building-step photos stored');
    return reply.status(201).send(result);
  });

  app.operation('listRoofPhotos', async (req) => {
    const { requestId } = req.params as { requestId: string };
    if ((await requests.findById(requestId)) === null) throw new NotFoundError('Päringut ei leitud');
    return { items: await service.list(requestId) };
  });

  app.operation('getRoofPhotoContent', async (req, reply) => {
    const { requestId, photoId } = req.params as { requestId: string; photoId: string };
    const data = await service.content(requestId, photoId);
    if (data === null) throw new NotFoundError('Fotot ei leitud');
    return reply
      .header('content-type', 'image/jpeg')
      .header('cache-control', 'private, max-age=3600')
      .header('x-content-type-options', 'nosniff')
      .send(data);
  });
}

// POST /v1/roof-requests (BE-4.1), GET /v1/roof-requests/{requestId} (BE-4.4), spam limits (BE-4.5).
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { CreateRoofRequest } from '@roofit/contracts';
import { NotFoundError, TooManyRequestsError } from '../../errors';
import { createRateLimiter } from '../../lib/rate-limit';
import { MEASURE_ROOF_JOB, type MeasureRoofJob } from '../../jobs/measure-roof';
import type { Queue } from '../../jobs/queue';
import { facadeStore } from '../../facade/store';
import { createPhotoRepo } from '../photos/repo';
import { MAX_PHOTOS, photoExpiry } from '../photos/service';
import { knownAppearance } from '../../showcase/known-building';
import { createRoofRequestRepo, newPublicToken } from './repo';
import { toPublic } from './mapper';

/** BE-4.5: 5 requests per hour per IP, and at most 3 per day for one e-mail address. */
const IP_LIMIT = { limit: 5, windowMs: 60 * 60 * 1000 };
const EMAIL_LIMIT = { perDay: 3, windowMs: 24 * 60 * 60 * 1000 };

export type RoofRequestRoutesOptions = { queue?: Queue };

export async function roofRequestRoutes(app: FastifyInstance, opts: RoofRequestRoutesOptions = {}) {
  const repo = createRoofRequestRepo(app.db);
  const photos = createPhotoRepo(app.db);
  const ipLimiter = createRateLimiter(IP_LIMIT);
  const queue = opts.queue;

  app.operation('createRoofRequest', async (req: FastifyRequest, reply) => {
    const body = req.body as CreateRoofRequest & { website?: string };

    // Honeypot: a real person leaves it empty. Answer 202 with a made-up id and store nothing,
    // so a bot cannot tell that it was caught (BE-4.1).
    if (typeof body.website === 'string' && body.website.trim() !== '') {
      req.log.info({ ip: req.ip }, 'roof request rejected by the honeypot');
      return reply.status(202).send({
        id: randomUUID(),
        publicToken: newPublicToken(),
        measurementStatus: 'queued' as const,
      });
    }

    const ip = ipLimiter.check(req.ip);
    if (!ip.allowed)
      throw new TooManyRequestsError(ip.retryAfterSeconds, 'Too many requests from this address');

    const since = new Date(Date.now() - EMAIL_LIMIT.windowMs);
    const sent = await repo.countByEmailSince(body.contact.email, since);
    if (sent >= EMAIL_LIMIT.perDay) {
      throw new TooManyRequestsError(60 * 60, 'Too many requests for this e-mail address');
    }

    const publicToken = newPublicToken();
    const created = await repo.create({
      address: body.address,
      buildingId: body.buildingId,
      contact: body.contact,
      notes: body.notes ?? null,
      // the contract sends `accepted: true`; what is stored is when it was accepted
      consent: { acceptedAt: new Date().toISOString(), textVersion: body.consent.textVersion },
      publicToken,
    });

    // A house with a saved facade keeps that model on every new request for it.
    const known = knownAppearance(body.buildingId);
    if (known) {
      const facades = facadeStore(app.config.photoStorageDir);
      if ((await facades.load(created.id)) === null) await facades.save(created.id, known);
    }

    // CC-9: photos from the building step belong to this request from now on
    if (body.buildingId && body.photoIds && body.photoIds.length > 0) {
      await photos.attach(
        body.photoIds.slice(0, MAX_PHOTOS),
        body.buildingId,
        created.id,
        photoExpiry(created.createdAt, app.config.retentionMonths),
      );
    }

    // measuring runs in the background; the customer gets the token straight away
    try {
      if (!queue) throw new Error('Measurement queue is not configured');
      await queue.publish<MeasureRoofJob>(MEASURE_ROOF_JOB, { requestId: created.id });
    } catch {
      // Keep the enquiry and return its access token. A late queue delivery skips this final state.
      await repo.setStatus(created.id, 'failed', {
        code: 'PROVIDER_ERROR',
        message: 'Mõõtmistööd ei õnnestunud järjekorda lisada. Päring on salvestatud.',
      });
      req.log.warn({ requestId: created.id }, 'measure-roof: queue publication failed');
    }

    return reply.status(202).send({
      id: created.id,
      publicToken,
      measurementStatus: 'queued' as const,
    });
  });

  app.operation('getRoofRequestPublic', async (req: FastifyRequest) => {
    const { requestId } = req.params as { requestId: string };
    const { token } = req.query as { token: string };

    // A wrong token and an unknown id are indistinguishable: both 404, never 401 (BE-4.4).
    const row = await repo.findByIdAndToken(requestId, token);
    if (row === null) throw new NotFoundError('No such request');

    return toPublic(row, {
      summaryEnabled: app.config.publicSummaryEnabled,
      photoCount: await photos.countByRequest(row.id),
    });
  });
}

import { Writable } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { buildApp, LOG_REDACT_PATHS } from '../../src/app';
import { loadConfig } from '../../src/config';
import type { Db, DbConnection } from '../../src/db';
import { createMeasureRoofHandler } from '../../src/jobs/measure-roof';
import { createInlineQueue } from '../../src/jobs/queue';
import { createRoofRequestRepo } from '../../src/modules/roof-requests/repo';
import { roofRequestRoutes } from '../../src/modules/roof-requests/routes';
import { createLod2BuildingProvider } from '../../src/providers/buildings/lod2';
import { createInAdsGeocoder } from '../../src/providers/geocoding/inads';
import type { RoofDataProvider } from '../../src/providers/roof-data';
import type { PanelLayout } from '@roofit/contracts';

describe('review reliability regressions', () => {
  it('keeps tokens and address searches out of request logs', async () => {
    let logs = '';
    const stream = new Writable({
      write(chunk, _encoding, done) {
        logs += String(chunk);
        done();
      },
    });
    const app = await buildApp(loadConfig({ NODE_ENV: 'test' }), {
      featureRoutes: false,
      logger: { level: 'info', stream, redact: { paths: LOG_REDACT_PATHS, censor: '[redacted]' } },
    });
    try {
      app.get('/probe', async () => ({ ok: true }));
      await app.inject('/probe?token=synthetic-secret&q=synthetic-address');
      expect(logs).not.toContain('synthetic-secret');
      expect(logs).not.toContain('synthetic-address');
      expect(logs).toContain('request completed');
    } finally {
      await app.close();
    }
  });

  it.each(['layout', 'measurement'] as const)('rolls back a failed %s write', async (operation) => {
    const state = { current: true, measurements: 0 };
    const tx = {
      panelLayout: {
        updateMany: async () => {
          state.current = false;
        },
        create: async () => {
          throw new Error('insert failed');
        },
      },
      roofMeasurement: {
        create: async () => {
          state.measurements++;
          return { id: 'm' };
        },
      },
    } as unknown as Db;
    const transaction = vi.fn(async (run: (client: Db) => Promise<unknown>) => {
      const before = { ...state };
      try {
        return await run(tx);
      } catch (error) {
        Object.assign(state, before);
        throw error;
      }
    });
    const repo = createRoofRequestRepo({ ...tx, $transaction: transaction } as unknown as DbConnection);
    const layout = {} as PanelLayout;
    const result =
      operation === 'layout'
        ? repo.saveLayout('r', 'm', layout)
        : repo.saveMeasurement(
            'r',
            { measuredAt: new Date().toISOString() } as Parameters<typeof repo.saveMeasurement>[1],
            layout,
          );
    await expect(result).rejects.toThrow('insert failed');
    expect(transaction).toHaveBeenCalledOnce();
    expect(state).toEqual({ current: true, measurements: 0 });
  });

  it.each([false, true])('handles persistence errors on lastAttempt=%s', async (lastAttempt) => {
    const row = { id: 'r', buildingId: 'b', measurementStatus: 'queued' };
    const db = {
      roofRequest: {
        findUnique: async () => row,
        update: async ({ data }: { data: object }) => {
          Object.assign(row, data);
        },
      },
      roofMeasurement: {
        create: async () => {
          throw new Error('write failed');
        },
      },
    } as unknown as Db;
    const roofData = {
      name: 'test',
      measure: async () => ({ measurement: {}, layout: null }),
    } as unknown as RoofDataProvider;
    await expect(
      createMeasureRoofHandler({ db, roofData })({ requestId: 'r' }, { attempt: 1, lastAttempt }),
    ).rejects.toThrow('write failed');
    expect(row.measurementStatus).toBe(lastAttempt ? 'failed' : 'measuring');
  });

  it('returns the saved enquiry token when publication fails and records a final error', async () => {
    const update = vi.fn();
    const db = {
      roofRequest: {
        count: async () => 0,
        create: async () => ({ id: 'saved' }),
        update,
      },
    } as unknown as Db;
    let handler: ((req: FastifyRequest, reply: FastifyReply) => Promise<unknown>) | undefined;
    const app = {
      db,
      operation: (id: string, fn: typeof handler) => {
        if (id === 'createRoofRequest') handler = fn;
      },
    } as unknown as FastifyInstance;
    const queue = {
      publish: async () => {
        throw new Error('unavailable');
      },
    } as unknown as NonNullable<Parameters<typeof roofRequestRoutes>[1]>['queue'];
    await roofRequestRoutes(app, { queue });
    const send = vi.fn();
    const reply = { status: vi.fn(() => ({ send })) } as unknown as FastifyReply;
    await handler!(
      {
        ip: '127.0.0.1',
        log: { warn: vi.fn() },
        body: {
          address: {},
          buildingId: 'b',
          contact: { email: 'test@example.test' },
          consent: { textVersion: 'test' },
        },
      } as unknown as FastifyRequest,
      reply,
    );
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'saved', publicToken: expect.any(String) }),
    );
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ measurementStatus: 'failed' }) }),
    );
  });

  it('accepts inline jobs immediately but waits for them on shutdown', async () => {
    let release: () => void = () => {};
    const queue = createInlineQueue();
    queue.work(
      'slow',
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    await queue.publish('slow', {});
    let stopped = false;
    const stopping = queue.stop().then(() => {
      stopped = true;
    });
    await Promise.resolve();
    expect(stopped).toBe(false);
    release();
    await stopping;
    expect(stopped).toBe(true);
  });

  it('finds the address building even after 200 farther candidates', async () => {
    const polygon = (lat: number) => ({
      type: 'Polygon',
      coordinates: [
        [
          [23.99999, lat - 0.00001],
          [24.00001, lat - 0.00001],
          [24.00001, lat + 0.00001],
          [23.99999, lat + 0.00001],
          [23.99999, lat - 0.00001],
        ],
      ],
    });
    const rows = Array.from({ length: 200 }, (_, i) => ({
      id: `far-${i}`,
      footprint: polygon(59.002),
      areaM2: 4,
    }));
    rows.push({ id: 'correct', footprint: polygon(59), areaM2: 4 });
    const db = {
      lod2Building: { findMany: async ({ take }: { take?: number }) => rows.slice(0, take) },
    } as unknown as Db;
    expect(await createLod2BuildingProvider(db).near(59, 24, 50)).toEqual([
      expect.objectContaining({ id: 'correct', containsAddressPoint: true }),
    ]);
  });

  it('keeps the In-ADS deadline active while reading the body', async () => {
    const geocoder = createInAdsGeocoder({
      timeoutMs: 10,
      fetch: (async (_url: Parameters<typeof fetch>[0], init?: RequestInit) => ({
        ok: true,
        json: () =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('body aborted')), { once: true });
          }),
      })) as unknown as typeof fetch,
    });
    await expect(geocoder.search('test', 1)).rejects.toMatchObject({ code: 'UPSTREAM_TIMEOUT' });
  });
});

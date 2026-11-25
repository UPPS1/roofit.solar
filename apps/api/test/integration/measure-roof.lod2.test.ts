// BE-6.1: LOD2 import, LOD2 building candidates, the LOD2 roof data provider and every end state
// of the measure-roof job, against the test database (each test rolled back).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RoofMeasurement } from '@roofit/contracts';
import type { Db, DbConnection } from '../../src/db';
import { createMeasureRoofHandler } from '../../src/jobs/measure-roof';
import { importLod2Files } from '../../src/lod2/import';
import { lod2Record } from '../../src/lod2/record';
import { createLod2Repo } from '../../src/lod2/repo';
import { hashToken } from '../../src/modules/roof-requests/repo';
import { createLod2BuildingProvider } from '../../src/providers/buildings/lod2';
import { createFixtureRoofDataProvider } from '../../src/providers/roof-data/fixture';
import { createLod2RoofDataProvider } from '../../src/providers/roof-data/lod2';
import type { RoofDataProvider } from '../../src/providers/roof-data/types';
import { createPvgisEstimator, createSimpleEstimator } from '../../src/providers/production';
import { createLayoutService } from '../../src/modules/layouts/service';
import { Prisma } from '../../src/db';
import { replayFetch } from '../helpers/pvgis';
import { createTestDb, withRollback } from '../helpers/db';

const require = createRequire(import.meta.url);
const RAW = new URL('../../test-data/raw/maaamet-lod2/', import.meta.url);
// fileURLToPath, not .pathname: on Windows the pathname is /C:/... and not a valid file path.
const raw = (id: string) => fileURLToPath(new URL(`${id}.gml`, RAW));
const VORU_70 = { id: 'ehr-104038430', lat: 58.370206, lng: 26.721988 };

let db: DbConnection;
beforeAll(() => {
  db = createTestDb();
});
afterAll(async () => {
  await db.$disconnect();
});

let seq = 0;
async function createRequest(tx: Db, buildingId: string | null) {
  seq++;
  return tx.roofRequest.create({
    data: {
      address: { id: 'test', label: 'Testi tn 1', lat: VORU_70.lat, lng: VORU_70.lng },
      buildingId,
      contact: { name: 'Testi Kasutaja', email: `lod2-${seq}@measure.test`, phone: null },
      contactEmail: `lod2-${seq}@measure.test`,
      consent: { acceptedAt: new Date().toISOString(), textVersion: 'privacy-2026-11' },
      publicTokenHash: hashToken(`lod2-test-token-${seq}-${Date.now()}`),
    },
  });
}

const importVoru = (tx: Db) =>
  importLod2Files(tx, [raw('voru-70-tartu'), raw('peetri-urvaste'), raw('sagadi-moisa')]);

describe('LOD2 import', () => {
  it('imports the buildings with their EHR ids, footprints and areas; re-import updates in place', async () => {
    await withRollback(db, async (tx) => {
      const first = await importVoru(tx);
      expect(first).toEqual({ files: 3, buildings: 3, imported: 3, skipped: 0 });
      const again = await importVoru(tx);
      expect(again.imported).toBe(3);
      expect(
        await tx.lod2Building.count({
          where: { id: { in: ['ehr-104038430', 'ehr-120213740', 'ehr-108035014'] } },
        }),
      ).toBe(3);
      const row = await createLod2Repo(tx).findById('ehr-104038430');
      expect(row).toEqual(
        expect.objectContaining({
          ehrCode: '104038430',
          adsOid: 'EE00770776',
          alsYear: '2020 madal',
          source: 'voru-70-tartu.gml',
        }),
      );
      expect(row!.areaM2).toBeCloseTo(267.1, 0);
    });
  });

  it('lod2Record: id from the EHR code; an element without geometry is skipped', () => {
    const record = lod2Record(readFileSync(raw('voru-70-tartu'), 'utf8'), 'x.gml');
    expect(record?.id).toBe('ehr-104038430');
    expect(record?.footprint.coordinates[0]!.length).toBeGreaterThanOrEqual(4);
    expect(lod2Record('<bldg:Building></bldg:Building>', 'x.gml')).toBeNull();
    // a building whose roof is unusable keeps a row (bounding box): see the GEOMETRY_INVALID test
  });
});

describe('LOD2 building candidates (BUILDINGS=lod2)', () => {
  it('the address point inside the house gives distanceM 0 and containsAddressPoint', async () => {
    await withRollback(db, async (tx) => {
      await importVoru(tx);
      const items = await createLod2BuildingProvider(tx).near(VORU_70.lat, VORU_70.lng, 50);
      expect(items[0]).toEqual(
        expect.objectContaining({ id: VORU_70.id, distanceM: 0, containsAddressPoint: true }),
      );
      expect(items.every((b) => b.distanceM <= 50)).toBe(true);
      // Sagadi is ~150 km away
      expect(items.some((b) => b.id === 'ehr-108035014')).toBe(false);
    });
  });
});

describe('LOD2 roof data provider', () => {
  it('measures the imported roof and lays out the default (first active) product', async () => {
    await withRollback(db, async (tx) => {
      await importVoru(tx);
      const data = await createLod2RoofDataProvider(tx, { now: () => new Date('2026-11-21') }).measure(
        VORU_70.id,
      );
      expect(data).not.toBeNull();
      const m = data!.measurement;
      expect(m.source).toEqual({ provider: 'lod2-ee', quality: 'medium', capturedAt: '2020-01-01' });
      expect(m.facets).toHaveLength(4);
      expect(m.totals.areaPlanM2).toBeCloseTo(267.1, 0);
      expect(m.warnings.map((w) => w.code)).toEqual(['OBSTACLES_UNKNOWN']);
      expect(m.drainage.gutterRuns).toHaveLength(1);
      expect(data!.layout?.productId).toBe('roofit-nuclick-180');
      expect(data!.layout!.totals.panelCount).toBeGreaterThan(0);
      expect(data!.raw).toEqual(expect.objectContaining({ provider: 'lod2-ee', ehrCode: '104038430' }));
    });
  });

  it('with PVGIS (recorded answers) the default layout carries the PVGIS production (BE-6.2)', async () => {
    await withRollback(db, async (tx) => {
      await importVoru(tx);
      const calls: string[] = [];
      const production = createPvgisEstimator({ fetch: replayFetch(calls) });
      const data = await createLod2RoofDataProvider(tx, { production }).measure(VORU_70.id);
      const layout = data!.layout!;
      expect(layout.production.method).toBe('pvgis');
      expect(layout.production.assumptions).toMatch(/^PVGIS 5\.3/);
      expect(layout.totals.annualKwh).toBeCloseTo(
        layout.perFacet.reduce((s, f) => s + f.annualKwh, 0),
        6,
      );
      expect(calls.length).toBeGreaterThan(0);
      // the provider locates the building at the imported footprint centre, as the recording did
      expect(calls.every((c) => c.includes('lat=58.370') && c.includes('lon=26.722'))).toBe(true);
    });
  });

  it('eave overhangs: typical without a register, from the register footprint with one (CC-16)', async () => {
    await withRollback(db, async (tx) => {
      await importVoru(tx);
      const plain = (await createLod2RoofDataProvider(tx).measure(VORU_70.id))!.measurement;
      expect(plain.building.overhangSource).toBe('default');
      expect(plain.edges.filter((e) => e.type === 'eave').every((e) => e.overhangM === 0.5)).toBe(true);
      expect(plain.edges.filter((e) => e.type === 'ridge').every((e) => e.overhangM === undefined)).toBe(
        true,
      );
      const asked: string[] = [];
      // Võru 70, Tartu: EHR has 239 m² at the walls under the 267.1 m² outline
      const register = async (code: string) => {
        asked.push(code);
        return { footprintM2: 239, outlineM2: 267.1 };
      };
      const data = (await createLod2RoofDataProvider(tx, { register }).measure(VORU_70.id))!;
      expect(asked).toEqual(['104038430']);
      expect(data.measurement.building.overhangSource).toBe('register');
      const eave = data.measurement.edges.find((e) => e.type === 'eave')!.overhangM!;
      expect(eave).toBeGreaterThan(0.3);
      expect(eave).toBeLessThan(0.6);
      // the roof itself does not change
      expect(data.measurement.totals.areaPlanM2).toBeCloseTo(plain.totals.areaPlanM2, 6);
      expect(data.raw).toEqual(expect.objectContaining({ register: { footprintM2: 239, outlineM2: 267.1 } }));
    });
  });

  it('an unknown building has no roof data (null)', async () => {
    await withRollback(db, async (tx) => {
      expect(await createLod2RoofDataProvider(tx).measure('ehr-000000000')).toBeNull();
    });
  });
});

describe('measure-roof job — every end state (BE-6.1)', () => {
  it('LOD2 building → measured, with the raw source data stored', async () => {
    await withRollback(db, async (tx) => {
      await importVoru(tx);
      const req = await createRequest(tx, VORU_70.id);
      await createMeasureRoofHandler({ db: tx, roofData: createLod2RoofDataProvider(tx) })({
        requestId: req.id,
      });
      const row = await status(tx, req.id);
      expect(row.measurementStatus).toBe('measured');
      expect(row.measurementError).toBeNull();
      expect(row.measurements).toHaveLength(1);
      expect(row.measurements[0]!.raw).toEqual(
        expect.objectContaining({ provider: 'lod2-ee', buildingId: VORU_70.id }),
      );
      expect(row.layouts.filter((l) => l.isCurrent)).toHaveLength(1);
    });
  });

  it('a building that is not in the data → needs_manual_review, NO_ROOF_DATA', async () => {
    await withRollback(db, async (tx) => {
      const req = await createRequest(tx, 'ehr-000000000');
      await createMeasureRoofHandler({ db: tx, roofData: createLod2RoofDataProvider(tx) })({
        requestId: req.id,
      });
      const row = await status(tx, req.id);
      expect(row.measurementStatus).toBe('needs_manual_review');
      expect(row.measurementError).toMatchObject({ code: 'NO_ROOF_DATA' });
    });
  });

  it('unusable LOD2 geometry → needs_manual_review, GEOMETRY_INVALID (no retry)', async () => {
    await withRollback(db, async (tx) => {
      // a building with walls and ground only: the adapter refuses it
      const walls = `<bldg:Building gml:id="w"><core:externalReference><core:informationSystem>https://www.ehr.ee/</core:informationSystem><core:externalObject><core:name>999</core:name></core:externalObject></core:externalReference>
        <gml:Polygon><gml:exterior><gml:LinearRing><gml:posList>6473000 659000 40 6473000 659010 40 6473008 659010 40 6473008 659000 40</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon>
        <gml:Polygon><gml:exterior><gml:LinearRing><gml:posList>6473000 659000 40 6473000 659010 40 6473000 659010 43 6473000 659000 43</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></bldg:Building>`;
      const record = lod2Record(walls, 'walls.gml')!;
      expect(record.id).toBe('ehr-999');
      await createLod2Repo(tx).upsertMany([record]);
      const req = await createRequest(tx, 'ehr-999');
      await createMeasureRoofHandler({ db: tx, roofData: createLod2RoofDataProvider(tx) })(
        { requestId: req.id },
        { attempt: 1, lastAttempt: false },
      );
      const row = await status(tx, req.id);
      expect(row.measurementStatus).toBe('needs_manual_review');
      expect(row.measurementError).toMatchObject({ code: 'GEOMETRY_INVALID' });
    });
  });

  it('no building chosen → needs_manual_review, CUSTOMER_SKIPPED_BUILDING', async () => {
    await withRollback(db, async (tx) => {
      const req = await createRequest(tx, null);
      await createMeasureRoofHandler({ db: tx, roofData: createLod2RoofDataProvider(tx) })({
        requestId: req.id,
      });
      expect((await status(tx, req.id)).measurementError).toMatchObject({
        code: 'CUSTOMER_SKIPPED_BUILDING',
      });
    });
  });

  it('a technical error is retried: the status stays measuring, a later attempt measures', async () => {
    await withRollback(db, async (tx) => {
      await importVoru(tx);
      const real = createLod2RoofDataProvider(tx);
      let calls = 0;
      const flaky: RoofDataProvider = {
        name: 'flaky',
        measure: async (id) => {
          calls++;
          if (calls === 1) throw new Error('connection reset');
          return real.measure(id);
        },
      };
      const handler = createMeasureRoofHandler({ db: tx, roofData: flaky });
      const req = await createRequest(tx, VORU_70.id);

      await expect(handler({ requestId: req.id }, { attempt: 1, lastAttempt: false })).rejects.toThrow(
        'connection reset',
      );
      expect((await status(tx, req.id)).measurementStatus).toBe('measuring');

      await handler({ requestId: req.id }, { attempt: 2, lastAttempt: false });
      const row = await status(tx, req.id);
      expect(row.measurementStatus).toBe('measured');
      expect(row.measurements).toHaveLength(1);
    });
  });

  it('a technical error on the last attempt → failed, PROVIDER_ERROR', async () => {
    await withRollback(db, async (tx) => {
      const broken: RoofDataProvider = {
        name: 'broken',
        measure: () => Promise.reject(new Error('timeout')),
      };
      const handler = createMeasureRoofHandler({ db: tx, roofData: broken });
      const req = await createRequest(tx, VORU_70.id);
      await expect(handler({ requestId: req.id }, { attempt: 1, lastAttempt: false })).rejects.toThrow();
      await expect(handler({ requestId: req.id }, { attempt: 4, lastAttempt: true })).rejects.toThrow();
      const row = await status(tx, req.id);
      expect(row.measurementStatus).toBe('failed');
      expect(row.measurementError).toMatchObject({ code: 'PROVIDER_ERROR' });
    });
  });

  it('a first attempt does not pick up a request that is already measuring', async () => {
    await withRollback(db, async (tx) => {
      const req = await createRequest(tx, VORU_70.id);
      await tx.roofRequest.update({ where: { id: req.id }, data: { measurementStatus: 'measuring' } });
      await createMeasureRoofHandler({ db: tx, roofData: createLod2RoofDataProvider(tx) })({
        requestId: req.id,
      });
      expect((await status(tx, req.id)).measurementStatus).toBe('measuring');
    });
  });
});

describe('the 5 synthetic test roofs through the whole job (BE-6.1 acceptance)', () => {
  it.each(['gable-10x8-30', 'hip-12x8-25', 'l-shape-valley', 'flat-15x10', 'gable-chimney'])(
    '%s → measured, totals as in the contract fixture',
    async (roofId) => {
      await withRollback(db, async (tx) => {
        const req = await createRequest(tx, `fixture-bld-${roofId}`);
        await createMeasureRoofHandler({ db: tx, roofData: createFixtureRoofDataProvider() })({
          requestId: req.id,
        });
        const row = await status(tx, req.id);
        expect(row.measurementStatus).toBe('measured');
        const expected = JSON.parse(
          readFileSync(require.resolve(`@roofit/contracts/fixtures/measurements/${roofId}.json`), 'utf8'),
        ) as RoofMeasurement;
        expect(row.measurements[0]!.totals).toEqual(expected.totals);
        expect(row.layouts.filter((l) => l.isCurrent)).toHaveLength(1);
      });
    },
  );
});

function status(tx: Db, id: string) {
  return tx.roofRequest.findUniqueOrThrow({ where: { id }, include: { measurements: true, layouts: true } });
}

describe('recomputing the layout of a LOD2 measurement (BE-6.3)', () => {
  it('from the stored CityGML and from the measurement alone: both give back the stored layout', async () => {
    await withRollback(db, async (tx) => {
      await importVoru(tx);
      const req = await createRequest(tx, VORU_70.id);
      await createMeasureRoofHandler({ db: tx, roofData: createLod2RoofDataProvider(tx) })({
        requestId: req.id,
      });
      const stored = await tx.panelLayout.findFirstOrThrow({ where: { requestId: req.id, isCurrent: true } });
      const storedTotals = stored.totals as { panelCount: number };
      const service = createLayoutService(tx, { production: createSimpleEstimator() });

      // raw.cityGml is there: the CityGML is parsed again
      const fromGml = await service.recompute(req.id, stored.params as never);
      expect(fromGml.totals.panelCount).toBe(storedTotals.panelCount);

      // without raw the model is rebuilt from facets + vertexHeightsM: same panels
      await tx.roofMeasurement.updateMany({ where: { requestId: req.id }, data: { raw: Prisma.DbNull } });
      const fromMeasurement = await service.recompute(req.id, stored.params as never);
      expect(fromMeasurement.totals.panelCount).toBe(storedTotals.panelCount);
      expect(fromMeasurement.perFacet.map((f) => f.panelCount)).toEqual(
        fromGml.perFacet.map((f) => f.panelCount),
      );

      // history: the first layout and the first recompute are no longer current
      const rows = await tx.panelLayout.findMany({ where: { requestId: req.id } });
      expect(rows).toHaveLength(3);
      expect(rows.filter((r) => r.isCurrent).map((r) => r.id)).toEqual([fromMeasurement.id]);
    });
  });

  it('a measurement without vertex heights → 409 MEASUREMENT_INCOMPLETE (re-measure)', async () => {
    await withRollback(db, async (tx) => {
      await importVoru(tx);
      const req = await createRequest(tx, VORU_70.id);
      await createMeasureRoofHandler({ db: tx, roofData: createLod2RoofDataProvider(tx) })({
        requestId: req.id,
      });
      const m = await tx.roofMeasurement.findFirstOrThrow({ where: { requestId: req.id } });
      const facets = (m.facets as { vertexHeightsM?: number[] }[]).map(({ vertexHeightsM: _h, ...f }) => f);
      await tx.roofMeasurement.update({ where: { id: m.id }, data: { raw: Prisma.DbNull, facets } });
      const stored = await tx.panelLayout.findFirstOrThrow({ where: { requestId: req.id, isCurrent: true } });
      await expect(
        createLayoutService(tx, { production: createSimpleEstimator() }).recompute(
          req.id,
          stored.params as never,
        ),
      ).rejects.toMatchObject({ status: 409, code: 'MEASUREMENT_INCOMPLETE' });
    });
  });
});

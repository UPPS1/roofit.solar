import { afterAll, describe, expect, it } from 'vitest';
import { createTestDb } from '../helpers/db';
import { createRoofRequestRepo } from '../../src/modules/roof-requests/repo';
import { toLayout, toMeasurement } from '../../src/modules/roof-requests/mapper';

const db = createTestDb();
afterAll(async () => {
  await db.$disconnect();
});

describe('atomic measurement and layout writes', () => {
  it.each(['layout', 'measurement'] as const)(
    'preserves current data after a rejected %s insert',
    async (operation) => {
      const request = await db.roofRequest.findFirstOrThrow({
        where: { measurementStatus: 'measured', layouts: { some: { isCurrent: true } } },
        include: {
          measurements: { orderBy: { measuredAt: 'desc' }, take: 1 },
          layouts: { where: { isCurrent: true } },
        },
      });
      const oldLayout = request.layouts[0]!;
      const measurement = request.measurements[0]!;
      const before = await db.roofMeasurement.count({ where: { requestId: request.id } });
      const repo = createRoofRequestRepo(db);
      const layout = { ...toLayout(oldLayout), productId: 'nonexistent-review-product' };
      const { id: _id, ...measured } = toMeasurement(measurement);
      const result =
        operation === 'layout'
          ? repo.saveLayout(request.id, measurement.id, layout)
          : repo.saveMeasurement(request.id, { ...measured, measuredAt: new Date().toISOString() }, layout);
      await expect(result).rejects.toMatchObject({ code: 'P2003' });
      expect(
        await db.panelLayout.findMany({
          where: { requestId: request.id, isCurrent: true },
          select: { id: true },
        }),
      ).toEqual([{ id: oldLayout.id }]);
      expect(await db.roofMeasurement.count({ where: { requestId: request.id } })).toBe(before);
      expect((await db.roofRequest.findUniqueOrThrow({ where: { id: request.id } })).measurementStatus).toBe(
        'measured',
      );
    },
  );
});

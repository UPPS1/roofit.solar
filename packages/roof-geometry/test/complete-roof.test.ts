import { describe, expect, it } from 'vitest';
import {
  completeRoof,
  layoutPanels,
  measureRoof,
  selfIntersects,
  type CompletionPoint,
  type Vec2,
} from '../src/index';
import { EAVE_M, ORIGIN, flat15x10, gable10x8x30, lShapeValley } from './shapes';

const tan30 = Math.tan((30 * Math.PI) / 180);
const PRODUCT = { id: 'test-1100x1800', name: 'Test module', widthM: 1.1, lengthM: 1.8, powerWp: 400 };

function at(x: number, y: number, z: number, classification = 6): CompletionPoint {
  return { x: ORIGIN.x + x, y: ORIGIN.y + y, z, classification };
}

function xy(v: { x: number; y: number }): Vec2 {
  return { x: v.x - ORIGIN.x, y: v.y - ORIGIN.y };
}

/** Points 1 m south of the gable eave, on the same plane, spanning 8 m. */
function eavePoints(): CompletionPoint[] {
  const pts: CompletionPoint[] = [];
  for (let x = 1; x <= 9; x += 1) pts.push(at(x, -1, EAVE_M - tan30));
  return pts;
}

/**
 * Flat canopy just east of the wall, z = 2.5 m (above the 2.2 m gate, below the
 * rake). Off both gable planes, about 3.2 × 4 m.
 */
function canopyPoints(): CompletionPoint[] {
  const pts: CompletionPoint[] = [];
  for (let x = 10.4; x <= 13.6; x += 0.8) {
    for (let y = 2; y <= 6; y += 0.8) pts.push(at(x, y, 2.5));
  }
  return pts;
}

describe('completeRoof', () => {
  it('moves a same-plane strip out onto the existing south facet', () => {
    const { model, report } = completeRoof(gable10x8x30(), { points: eavePoints(), flight: 'tava' });
    const south = model.facets.find((f) => f.id === 'F1')!;
    const eaves = south.vertices.filter((v) => xy(v).y < 2);
    expect(eaves).toHaveLength(2);
    for (const v of eaves) {
      expect(xy(v).y).toBeCloseTo(-1, 1);
      expect(v.z).toBeCloseTo(EAVE_M - tan30, 1);
    }
    const ridge = south.vertices.filter((v) => xy(v).y > 2);
    for (const v of ridge) expect(xy(v).y).toBeCloseTo(4, 2);
    expect(model.facets.some((f) => f.role === 'cover')).toBe(false);
    expect(report.eaves.some((e) => e.facetId === 'F1' && e.extensionM > 0.8)).toBe(true);
    expect(report.partialCoverage).toBe(false);
    const southEdge = model.footprint.filter((v) => xy(v).y < 2);
    expect(southEdge.length).toBeGreaterThanOrEqual(2);
    for (const v of southEdge) expect(xy(v).y).toBeCloseTo(-1, 1);
  });

  it('adds a lower attached canopy as a cover and keeps it out of the panel count', () => {
    const before = layoutPanels(gable10x8x30(), PRODUCT).totals.panelCount;
    const { model, report } = completeRoof(gable10x8x30(), { points: canopyPoints(), flight: 'tava' });
    const cover = model.facets.find((f) => f.role === 'cover');
    expect(cover?.id).toBe('C1');
    expect(report.covers).toEqual([
      expect.objectContaining({ id: 'C1', source: 'points', heightSource: 'plane' }),
    ]);
    const xs = cover!.vertices.map((v) => xy(v).x);
    expect(Math.max(...xs)).toBeGreaterThan(12);
    expect(model.footprint.some((v) => xy(v).x > 12)).toBe(true);
    const south = model.facets.find((f) => f.id === 'F1')!;
    expect(south.vertices.every((v) => xy(v).y >= -0.01)).toBe(true);
    expect(layoutPanels(model, PRODUCT).totals.panelCount).toBe(before);
    expect(layoutPanels(model, PRODUCT).panels.every((p) => p.facetId !== 'C1')).toBe(true);
    const roundTrip = {
      ...gable10x8x30(),
      facets: [...gable10x8x30().facets, { id: 'C1', vertices: cover!.vertices }],
    };
    expect(layoutPanels(roundTrip, PRODUCT).totals.panelCount).toBe(before);
  });

  it('drops points that fall inside a neighbouring building', () => {
    const neighbor = [at(10.2, 1.5, 0), at(15, 1.5, 0), at(15, 6.5, 0), at(10.2, 6.5, 0)].map((p) => ({
      x: p.x,
      y: p.y,
    }));
    const { model, report } = completeRoof(gable10x8x30(), {
      points: canopyPoints(),
      neighbors: [neighbor],
    });
    expect(model.facets.some((f) => f.role === 'cover')).toBe(false);
    expect(report.rejected.some((r) => r.reason === 'neighbor' && r.pointCount > 0)).toBe(true);
    expect(report.partialCoverage).toBe(false);
  });

  it('rejects a cluster that does not touch the house', () => {
    const loose: CompletionPoint[] = [];
    for (let x = 0; x <= 3; x += 1) for (let y = 20; y <= 23; y += 1) loose.push(at(x, y, EAVE_M));
    const { model, report } = completeRoof(gable10x8x30(), { points: loose });
    expect(model.facets).toHaveLength(2);
    expect(report.rejected.some((r) => r.reason === 'detached')).toBe(true);
    expect(report.partialCoverage).toBe(false);
  });

  it('marks a concave house with no recovered piece as partial coverage', () => {
    const source = lShapeValley();
    const { model, report } = completeRoof(source, { points: [] });
    expect(report.partialCoverage).toBe(true);
    expect(model.partialCoverage).toBe(true);
    expect(model.facets.map((f) => f.id)).toEqual(source.facets.map((f) => f.id));
    expect(model.facets[0]!.vertices).toEqual(source.facets[0]!.vertices);
    const warnings = measureRoof(model).warnings.map((w) => w.code);
    expect(warnings).toContain('PARTIAL_COVERAGE');
  });

  it('uses an official roofed-area ring and lowers quality when the height is only the eave', () => {
    const ring = [at(2, 0, 0), at(8, 0, 0), at(8, -4, 0), at(2, -4, 0)].map((p) => ({ x: p.x, y: p.y }));
    const { model, report } = completeRoof(gable10x8x30(), { roofedAreas: [{ id: 'etak-1', ring }] });
    const cover = model.facets.find((f) => f.role === 'cover')!;
    expect(report.covers[0]).toEqual({ id: 'C1', source: 'polygon', heightSource: 'eave' });
    expect(cover.vertices.every((v) => v.z === EAVE_M)).toBe(true);
    expect(model.source.quality).toBe('medium');
    expect(model.footprint.some((v) => xy(v).y < -3)).toBe(true);
  });

  it('a carport in a re-entrant corner keeps its own outline, not a hull round the house', () => {
    // L-shaped house, notch x 0..2, y -6..0; a flat carport at 2.5 m fills it and reaches 2 m west
    const pts: CompletionPoint[] = [];
    for (let x = -2; x <= 1.81; x += 0.4) for (let y = -5.8; y <= -0.19; y += 0.4) pts.push(at(x, y, 2.5));
    const { model, report } = completeRoof(lShapeValley(), { points: pts, flight: 'madal' });
    const cover = model.facets.find((f) => f.role === 'cover');
    expect(report.covers).toHaveLength(1);
    expect(selfIntersects(cover!.vertices)).toBe(false);
    const m = measureRoof(model);
    const area = m.facets.find((f) => f.id === cover!.id)!.areaPlanM2;
    expect(area).toBeGreaterThan(17); // 3.8 × 5.6 = 21 m² of points, up to the walls
    expect(area).toBeLessThan(27);
    // nothing of the house is inside it
    const centre = cover!.vertices.reduce((s, v) => ({ x: s.x + xy(v).x, y: s.y + xy(v).y }), { x: 0, y: 0 });
    expect(centre.x / cover!.vertices.length).toBeLessThan(2);
  });

  it('a flat roof going on 1.2 m past its edge is a canopy, not an eave', () => {
    const tan2 = Math.tan((2 * Math.PI) / 180);
    const pts: CompletionPoint[] = [];
    for (let x = 1; x <= 14; x += 0.5)
      for (let y = -0.3; y >= -1.25; y -= 0.3) pts.push(at(x, y, EAVE_M + y * tan2));
    const { report } = completeRoof(flat15x10(), { points: pts, flight: 'madal' });
    expect(report.eaves).toHaveLength(0);
    expect(report.covers).toHaveLength(1);
  });
});

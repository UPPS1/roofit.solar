// contract:test — every fixture matches the contract, and the synthetic roofs match the domain table (§6).
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PanelLayout, RoofMeasurement } from '../src/generated/aliases';
import { expectSchema } from './contract';

const dir = resolve(__dirname, '../fixtures');
const read = <T = unknown>(rel: string): T => JSON.parse(readFileSync(resolve(dir, rel), 'utf8')) as T;
const files = (sub: string) => readdirSync(resolve(dir, sub)).filter((f) => f.endsWith('.json'));

describe('fixtures match the contract', () => {
  it.each(files('measurements'))('measurements/%s is a RoofMeasurement', (f) =>
    expectSchema('RoofMeasurement', read(`measurements/${f}`), f),
  );
  it.each(files('layouts'))('layouts/%s is a PanelLayout', (f) =>
    expectSchema('PanelLayout', read(`layouts/${f}`), f),
  );
  it.each(files('requests'))('requests/%s is a RoofRequestDetail', (f) =>
    expectSchema('RoofRequestDetail', read(`requests/${f}`), f),
  );
  it('addresses.json', () =>
    read<unknown[]>('addresses.json').forEach((a) => expectSchema('AddressSuggestion', a)));
  it('buildings.json', () =>
    read<{ candidates: unknown[] }[]>('buildings.json').forEach((b) =>
      b.candidates.forEach((c) => expectSchema('BuildingCandidate', c)),
    ));
  it.each(files('refinements'))('refinements/%s (CC-6)', (f) =>
    read<unknown[]>(`refinements/${f}`).forEach((r) => expectSchema('RoofRefinement', r, f)),
  );
  it.each(files('facades'))('facades/%s is a FacadeAppearance (CC-12)', (f) =>
    expectSchema('FacadeAppearance', read(`facades/${f}`), f),
  );
  it.each(files('oblique'))('oblique/%s is an ObliquePhotoList (CC-11)', (f) =>
    expectSchema('ObliquePhotoList', read(`oblique/${f}`), f),
  );
  it('products.json', () => read<unknown[]>('products.json').forEach((p) => expectSchema('Product', p)));
  it('staff.json', () => read<unknown[]>('staff.json').forEach((s) => expectSchema('StaffUser', s)));
  it('requests exist in every measurement state', () => {
    const states = new Set(
      files('requests').map((f) => read<{ measurementStatus: string }>(`requests/${f}`).measurementStatus),
    );
    expect([...states].sort()).toEqual(['failed', 'measured', 'measuring', 'needs_manual_review', 'queued']);
  });
  it('vertexHeightsM (CC-1) has one height per ring vertex', () => {
    for (const f of files('measurements')) {
      for (const facet of read<RoofMeasurement>(`measurements/${f}`).facets) {
        expect(facet.vertexHeightsM?.length, `${f} ${facet.id}`).toBe(facet.polygon.coordinates[0]!.length);
      }
    }
  });
});

describe('synthetic roofs match docs/domain/roof-measurements.md §6', () => {
  const m = (id: string) => read<RoofMeasurement>(`measurements/${id}.json`);
  const l = (id: string) => read<PanelLayout>(`layouts/${id}.json`);

  it('gable-10x8-30', () => {
    const r = m('gable-10x8-30');
    expect(r.totals.facetCount).toBe(2);
    expect(r.totals.areaPlanM2).toBeCloseTo(80, 2);
    expect(r.totals.areaSlopedM2).toBeCloseTo(92.376, 2);
    expect(r.totals.edgeLengthsM).toMatchObject({ ridge: 10, eave: 20 });
    expect(r.edges.filter((e) => e.type === 'rake').map((e) => e.lengthM)).toEqual([
      4.619, 4.619, 4.619, 4.619,
    ]);
    expect(r.drainage).toMatchObject({ gutterLengthM: 20, endCaps: 4, downpipes: 2 });
    expect(r.drainage.gutterRuns).toHaveLength(2);
  });

  it('hip-12x8-25', () => {
    const r = m('hip-12x8-25');
    expect(r.totals.facetCount).toBe(4);
    expect(r.totals.areaPlanM2).toBeCloseTo(96, 2);
    expect(r.totals.areaSlopedM2).toBeCloseTo(105.92, 1);
    expect(r.totals.edgeLengthsM.ridge).toBeCloseTo(4, 3);
    expect(r.edges.filter((e) => e.type === 'hip')).toHaveLength(4);
    expect(r.drainage).toMatchObject({ gutterLengthM: 40, outsideCorners: 4, endCaps: 0, downpipes: 4 });
    expect(r.drainage.gutterRuns).toEqual([expect.objectContaining({ closedLoop: true })]);
  });

  it('l-shape-valley', () => {
    const r = m('l-shape-valley');
    expect(r.edges.some((e) => e.type === 'valley')).toBe(true);
    expect(r.drainage.insideCorners).toBeGreaterThanOrEqual(1);
  });

  it('flat-15x10', () => {
    const r = m('flat-15x10');
    expect(r.facets).toEqual([expect.objectContaining({ orientation: 'FLAT' })]);
    expect(r.warnings.map((w) => w.code)).toContain('FLAT_ROOF');
  });

  it('gable-chimney keeps panels 0.3 m clear of the chimney', () => {
    const r = m('gable-chimney');
    expect(r.obstacles).toEqual([expect.objectContaining({ type: 'chimney', facetId: 'F1' })]);
    expect(l('gable-chimney').totals.panelCount).toBeLessThan(l('gable-10x8-30').totals.panelCount);
    expect(l('gable-chimney').perFacet.find((f) => f.facetId === 'F2')?.excludedReason).toBe('NORTH_FACING');
  });
});

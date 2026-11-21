import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  GeometryError,
  LOD2_PROVIDER,
  lod2ToRoofModel,
  measureRoof,
  parseLod2CityGml,
  type Lod2Building,
  type Vec3,
} from '../../src/index';

const DIR = new URL('../fixtures/raw/lod2-ee/', import.meta.url);
const raw = (id: string) => readFileSync(new URL(`${id}.gml`, DIR), 'utf8');
const AS_OF = '2026-11-21';

describe('parseLod2CityGml', () => {
  it('reads ids, attributes and surfaces; swaps the N,E axis order to x = east, y = north', () => {
    const b = parseLod2CityGml(raw('voru-70-tartu'));
    expect(b.ehrCode).toBe('104038430'); // same as In-ADS `tunnus` in addresses.json
    expect(b.adsOid).toBe('EE00770776');
    expect(b.alsYear).toBe('2020 madal');
    expect(b.measuredHeightM).toBeCloseTo(10.97, 6);
    expect(b.surfaces).toHaveLength(11);
    expect(b.droppedHoles).toBe(0);
    for (const v of b.surfaces.flat()) {
      expect(v.x).toBeGreaterThan(370_000); // easting range of Estonia
      expect(v.x).toBeLessThan(740_000);
      expect(v.y).toBeGreaterThan(6_370_000); // northing range
      expect(v.y).toBeLessThan(6_640_000);
    }
  });

  it('drops the exactly repeated vertices of the source files', () => {
    for (const ring of parseLod2CityGml(raw('kreutzwaldi-31-voru')).surfaces) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!;
        const b = ring[(i + 1) % ring.length]!;
        expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(0.001);
      }
    }
  });

  it('works with the original gml:/bldg:/core: prefixes and counts holes', () => {
    const xml = `<bldg:Building gml:id="b1"><core:externalReference><core:informationSystem>https://www.ehr.ee/</core:informationSystem><core:externalObject><core:name>123</core:name></core:externalObject></core:externalReference>
      <gen:stringAttribute name="als_aasta"><gen:value>2022 madal</gen:value></gen:stringAttribute>
      <gml:Polygon><gml:exterior><gml:LinearRing><gml:posList>6473000 659000 40 6473000 659010 40 6473008 659010 44 6473000 659000 40</gml:posList></gml:LinearRing></gml:exterior>
      <gml:interior><gml:LinearRing><gml:posList>6473001 659001 40 6473001 659002 40 6473002 659002 40</gml:posList></gml:LinearRing></gml:interior></gml:Polygon></bldg:Building>`;
    const b = parseLod2CityGml(xml);
    expect(b.gmlId).toBe('b1');
    expect(b.ehrCode).toBe('123');
    expect(b.alsYear).toBe('2022 madal');
    expect(b.surfaces).toEqual([
      [
        { x: 659000, y: 6473000, z: 40 },
        { x: 659010, y: 6473000, z: 40 },
        { x: 659010, y: 6473008, z: 44 },
      ],
    ]);
    expect(b.droppedHoles).toBe(1);
  });
});

// BE-5.6 "valmis kui": 3 real addresses are converted; facet count and total area are plausible.
// Reference values: LOD2 coverage (BE-0.2) and the LiDAR comparison (BE-0.3, ADR 0001).
describe('real buildings (BE-0.3 raw data)', () => {
  it('voru-70-tartu: hip roof — 4 facets at ~29°, 267 m², one closed gutter loop with 4 corners', () => {
    const model = lod2ToRoofModel(raw('voru-70-tartu'), { asOf: AS_OF });
    const m = measureRoof(model);
    expect(m.facets).toHaveLength(4);
    for (const f of m.facets) {
      expect(f.pitchDeg).toBeGreaterThan(28.5);
      expect(f.pitchDeg).toBeLessThan(30);
    }
    expect(m.facets.map((f) => f.orientation).sort()).toEqual(['E', 'N', 'S', 'W']);
    expect(m.totals.areaPlanM2).toBeCloseTo(267.1, 0);
    expect(m.totals.edgeLengthsM.hip).toBeGreaterThan(0);
    expect(m.totals.edgeLengthsM.ridge).toBeGreaterThan(0);
    expect(m.drainage.gutterRuns).toHaveLength(1);
    expect(m.drainage.gutterRuns[0]!.closedLoop).toBe(true);
    expect(m.drainage.outsideCorners).toBe(4);
    // LiDAR (2024) found 257 m² for the same roof: within 5 %
    expect(Math.abs(m.totals.areaPlanM2 - 257.2) / 257.2).toBeLessThan(0.05);
  });

  it('peetri-urvaste: L-shaped farmhouse — 7 facets, main slopes ~38°, 290 m², at least one valley', () => {
    const m = measureRoof(lod2ToRoofModel(raw('peetri-urvaste'), { asOf: AS_OF }));
    expect(m.facets).toHaveLength(7);
    const main = [...m.facets].sort((a, b) => b.areaPlanM2 - a.areaPlanM2).slice(0, 2);
    for (const f of main) expect(Math.abs(f.pitchDeg - 38.5)).toBeLessThan(1);
    expect(m.totals.areaPlanM2).toBeCloseTo(290.3, 0);
    expect(m.edges.some((e) => e.type === 'valley')).toBe(true);
  });

  it('sagadi-moisa: mansard — 9 facets in two pitch bands (14–17° and 37–43°), 1049 m²', () => {
    const m = measureRoof(lod2ToRoofModel(raw('sagadi-moisa'), { asOf: AS_OF }));
    expect(m.facets).toHaveLength(9);
    for (const f of m.facets) {
      const band = (f.pitchDeg > 13 && f.pitchDeg < 18) || (f.pitchDeg > 36 && f.pitchDeg < 43);
      expect(band, `pitch ${f.pitchDeg}`).toBe(true);
    }
    expect(m.totals.areaPlanM2).toBeCloseTo(1048.8, 0);
  });

  it('source, heights and warnings follow ADR 0001', () => {
    const model = lod2ToRoofModel(raw('voru-70-tartu'), { asOf: AS_OF });
    expect(model.source).toEqual({ provider: LOD2_PROVIDER, quality: 'medium', capturedAt: '2020-01-01' });
    expect(model.obstaclesKnown).toBe(false);
    expect(model.heightsKnown).toBe(true);
    expect(model.groundZ).toBeGreaterThan(40); // absolute EH2000 height of the ground in Tartu
    const m = measureRoof(model);
    expect(m.warnings.map((w) => w.code)).toEqual(['OBSTACLES_UNKNOWN']);
    expect(m.building.eaveHeightM).toBeGreaterThan(5);
    expect(m.building.ridgeHeightM).toBeCloseTo(10.97, 1); // = LOD2 measuredHeight
    expect(m.facets.every((f) => (f.vertexHeightsM ?? []).every((z) => z >= 0 && z < 12))).toBe(true);
  });

  it('quality is high when the laser scan is at most 5 years old', () => {
    expect(lod2ToRoofModel(raw('voru-70-tartu'), { asOf: '2024-06-01' }).source.quality).toBe('high');
    expect(lod2ToRoofModel(raw('voru-70-tartu'), { asOf: '2025-01-02' }).source.quality).toBe('medium');
    expect(() => lod2ToRoofModel(raw('voru-70-tartu'), { asOf: 'yesterday' })).toThrow(RangeError);
  });

  it('every saved building either measures or fails with GeometryError (never another error)', () => {
    const files = readdirSync(DIR).filter((f) => f.endsWith('.gml'));
    expect(files).toHaveLength(15);
    let ok = 0;
    for (const f of files) {
      try {
        measureRoof(lod2ToRoofModel(readFileSync(new URL(f, DIR), 'utf8'), { asOf: AS_OF }));
        ok++;
      } catch (e) {
        expect(e, f).toBeInstanceOf(GeometryError);
        expect((e as GeometryError).code).toBe('GEOMETRY_INVALID');
      }
    }
    expect(ok).toBeGreaterThanOrEqual(14); // known: mustakivi-tee-13 (shopping centre) is refused
  });
});

describe('merging and invalid input', () => {
  const O = { x: 659000, y: 6473000 };
  const G = 40; // ground height (EH2000)
  const p = (x: number, y: number, z: number): Vec3 => ({ x: O.x + x, y: O.y + y, z: G + z });
  const building = (surfaces: Vec3[][], droppedHoles = 0): Lod2Building => ({
    gmlId: null,
    ehrCode: null,
    adsOid: null,
    etakId: null,
    alsYear: '2022 madal',
    lod2Modified: null,
    measuredHeightM: null,
    surfaces,
    droppedHoles,
  });
  const ground = [p(0, 0, 0), p(10, 0, 0), p(10, 8, 0), p(0, 8, 0)];
  const wall = [p(0, 0, 0), p(10, 0, 0), p(10, 0, 3), p(0, 0, 3)];
  // gable 10 × 8 m, 30°, south slope split into two coplanar polygons (as LOD2 often does)
  const h = 3 + 4 * Math.tan(Math.PI / 6);
  const southA = [p(0, 0, 3), p(6, 0, 3), p(6, 4, h), p(0, 4, h)];
  const southB = [p(6, 0, 3), p(10, 0, 3), p(10, 4, h), p(6, 4, h)];
  const north = [p(0, 4, h), p(10, 4, h), p(10, 8, 3), p(0, 8, 3)];

  it('merges edge-connected coplanar polygons into one facet and drops walls and ground', () => {
    const model = lod2ToRoofModel(building([ground, wall, southA, southB, north]), { asOf: AS_OF });
    expect(model.facets).toHaveLength(2);
    expect(model.groundZ).toBeCloseTo(G, 9);
    const m = measureRoof(model);
    expect(m.totals.areaPlanM2).toBeCloseTo(80, 6);
    expect(m.totals.edgeLengthsM.ridge).toBeCloseTo(10, 6);
    expect(m.drainage.gutterLengthM).toBeCloseTo(20, 6);
    expect(m.warnings.map((w) => w.code)).toEqual(['OBSTACLES_UNKNOWN']);
  });

  it('dropped holes are reported as GEOMETRY_REPAIRED', () => {
    const m = measureRoof(lod2ToRoofModel(building([ground, southA, southB, north], 1), { asOf: AS_OF }));
    expect(m.warnings.map((w) => w.code).sort()).toEqual(['GEOMETRY_REPAIRED', 'OBSTACLES_UNKNOWN']);
  });

  it.each([
    ['not XML at all', 'hello'],
    ['Building without surfaces', '<bldg:Building gml:id="x"></bldg:Building>'],
    [
      'posList that is not 3D',
      '<bldg:Building><gml:Polygon><gml:exterior><gml:LinearRing><gml:posList>1 2 3 4</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></bldg:Building>',
    ],
  ])('invalid raw data (%s) → GeometryError (GEOMETRY_INVALID)', (_name, xml) => {
    expect(() => lod2ToRoofModel(xml, { asOf: AS_OF })).toThrow(GeometryError);
  });

  it('a building with only walls and ground has no roof → GeometryError', () => {
    expect(() => lod2ToRoofModel(building([ground, wall]), { asOf: AS_OF })).toThrow(/no roof/);
  });
});

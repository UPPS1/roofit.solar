import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import pillirooLayout from '@roofit/contracts/fixtures/layouts/pilliroo-11.json';
import gable from '@roofit/contracts/fixtures/measurements/gable-10x8-30.json';
import pilliroo from '@roofit/contracts/fixtures/measurements/pilliroo-11.json';
import { describe, expect, it } from 'vitest';
import { CATALOG, productById } from './catalog';
import {
  eur,
  gutterCalc,
  INSTALL_DEFAULTS,
  installCalc,
  mainPitch,
  parsePrice,
  polygonArea,
  quoteCalc,
  quoteNotes,
  solarQuantities,
  type GutterOverrides,
} from './calc';

const m = pilliroo as unknown as RoofMeasurement;
const layout = pillirooLayout as unknown as PanelLayout;
const none: GutterOverrides = { downpipes: null, pipeLengthM: null, qty: {}, price: {}, placement: 'ends' };
const eaves = (x: RoofMeasurement) => x.edges.filter((e) => e.type === 'eave').map((e) => e.id);

describe('prices', () => {
  it('formats entered prices as 3000.00 € with no thousands separator, missing ones as X', () => {
    expect(eur(3000)).toBe('3000.00 €');
    expect(eur(12500.5)).toBe('12500.50 €');
    expect(eur(-300)).toBe('-300.00 €');
    expect(eur(null)).toBe('X');
  });
  it('reads a decimal comma or point and ignores spaces', () => {
    expect(parsePrice('12500,5')).toBe(12500.5);
    expect(parsePrice('12 500.50')).toBe(12500.5);
    expect(parsePrice('')).toBeNull();
    expect(parsePrice('abc')).toBeNull();
  });
});

describe('roof and solar quantities', () => {
  it('main pitch is the largest sloped surface', () => {
    expect(mainPitch(m)).toBeCloseTo(22.8, 1);
  });

  it('flat parts are too flat for Roofit (10°); modules fit the layout’s panel area', () => {
    const nuclick = productById('nuclick');
    const q = solarQuantities(m, layout, nuclick, nuclick.variants[0]!);
    const flat = m.facets.filter((f) => f.pitchDeg < 10).reduce((a, f) => a + f.areaSlopedM2, 0);
    expect(q.unfitM2).toBeCloseTo(flat, 6);
    expect(q.fitM2 + q.unfitM2).toBeCloseTo(m.totals.areaSlopedM2, 2);
    expect(q.modules).toBe(Math.floor(layout.totals.usableAreaM2 / (2.051 * 0.475)));
    expect(q.kwp).toBeCloseTo((q.modules * 180) / 1000, 9);
    expect(q.kwh).toBeCloseTo((layout.totals.annualKwh * q.kwp) / layout.totals.kwp, 6);
  });

  it('shorter coloured modules: more of them on the same area', () => {
    const black = productById('velario');
    const grey = productById('velario-iron-grey');
    expect(solarQuantities(m, layout, grey, grey.variants[0]!).modules).toBeGreaterThan(
      solarQuantities(m, layout, black, black.variants[0]!).modules,
    );
  });

  it('every catalog product is Roofit.Solar solar roofing with a 10° minimum pitch', () => {
    expect(CATALOG.map((p) => p.name)).toEqual([
      'NuClick® 2.0',
      'Velario® Slim',
      'Velario® Slim Iron Grey',
      'Velario® Slim Pale Green',
      'Velario® Slim Terracotta',
    ]);
    expect(CATALOG.every((p) => p.manufacturer === 'roofit' && p.minPitchDeg === 10)).toBe(true);
  });
});

describe('area measuring', () => {
  it('a 2 × 3 m rectangle on a 30° slope is 6 m²', () => {
    const s = Math.sin(Math.PI / 6);
    const c = Math.cos(Math.PI / 6);
    const pts = [
      [0, 0, 0],
      [2, 0, 0],
      [2, 3 * s, -3 * c],
      [0, 3 * s, -3 * c],
    ] as const;
    const r = polygonArea(pts);
    expect(r.areaM2).toBeCloseTo(6, 9);
    expect(r.offPlaneM).toBeCloseTo(0, 9);
  });
  it('points off one plane are reported', () => {
    expect(
      polygonArea([
        [0, 0, 0],
        [2, 0, 0],
        [2, 1, 2],
        [0, 0, 2],
      ]).offPlaneM,
    ).toBeGreaterThan(0.1);
  });
});

describe('gutters', () => {
  it('all eaves: the API’s drainage numbers', () => {
    const g = gutterCalc(m, new Set(eaves(m)), none);
    expect(g.lengthM).toBeCloseTo(m.drainage.gutterLengthM, 3);
    expect(g.downpipes).toBe(m.drainage.downpipes);
    const qty = Object.fromEntries(g.rows.map((r) => [r.part, r.qty]));
    expect(qty.endCaps).toBe(m.drainage.endCaps);
    expect(qty.outsideCorners).toBe(m.drainage.outsideCorners);
    expect(qty.insideCorners).toBe(m.drainage.insideCorners);
    expect(qty.outlets).toBe(m.drainage.downpipes);
    expect(g.downpipeSpots).toHaveLength(g.downpipes);
    expect(g.total).toBeNull();
  });

  it('one eave less: shorter gutter, downpipes by the API’s rule', () => {
    const ids = eaves(m);
    const g = gutterCalc(m, new Set(ids.slice(1)), none);
    const dropped = m.edges.find((e) => e.id === ids[0])!.lengthM;
    expect(g.lengthM).toBeCloseTo(m.drainage.gutterLengthM - dropped, 2);
    expect(g.selected).toBe(ids.length - 1);
  });

  it('a total once every component in use has a price; edits override quantities', () => {
    const price = Object.fromEntries(
      [
        'sections',
        'brackets',
        'connectors',
        'endCaps',
        'outsideCorners',
        'insideCorners',
        'outlets',
        'downpipe',
        'elbows',
        'pipeBrackets',
        'shoes',
      ].map((k) => [k, 2]),
    );
    const g = gutterCalc(
      gable as unknown as RoofMeasurement,
      new Set(eaves(gable as unknown as RoofMeasurement)),
      {
        ...none,
        price,
        qty: { brackets: 100 },
      },
    );
    expect(g.rows.find((r) => r.part === 'brackets')!.qty).toBe(100);
    expect(g.total).toBeCloseTo(
      g.rows.reduce((a, r) => a + r.qty * 2, 0),
      9,
    );
  });
});

describe('installation and quotation', () => {
  const g = { lengthM: 20, downpipes: 2 };
  const q = { fitM2: 90, roofM2: 92, kwp: 5, solar: true };

  it('nothing is priced by default: every sum is X', () => {
    const inst = installCalc(INSTALL_DEFAULTS, q, g);
    expect(inst.labour).toBeNull();
    expect(inst.extra).toBeNull();
    const quote = quoteCalc({ roofingMaterials: null, adjustment: null, vatPct: 24 }, null, inst);
    expect(quote.total).toBeNull();
  });

  it('entered rates times measured quantities; optional lines count as none', () => {
    const inst = installCalc(
      {
        ...INSTALL_DEFAULTS,
        rateM2: 20,
        gutterPerM: 8,
        downpipeEach: 30,
        removePerM2: 5,
        scaffolding: 1500,
        transport: 250,
        solarPerKwp: 400,
        electrical: 2200,
      },
      q,
      g,
    );
    expect(inst.labour).toBeCloseTo(20 * 90 + 8 * 20 + 30 * 2 + 400 * 5, 9);
    expect(inst.extra).toBeCloseTo(5 * 92 + 1500 + 250 + 2200, 9);
    const quote = quoteCalc({ roofingMaterials: 10000, adjustment: -100, vatPct: 24 }, 500, inst);
    const sub = 10000 + 500 + inst.labour! + inst.extra! - 100;
    expect(quote.subtotal).toBeCloseTo(sub, 9);
    expect(quote.total).toBeCloseTo(sub * 1.24, 9);
  });

  it('the notes summary fits the API’s 2000 characters', () => {
    expect(quoteNotes(['a', null, 'b'])).toBe('a\nb');
    expect(quoteNotes(['x'.repeat(3000)])).toHaveLength(2000);
  });
});

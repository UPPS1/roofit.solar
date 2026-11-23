// AI-1: the roof refiner without network: pixel frames and the WMS request, the overlay, the
// conversion of the agent's answer, the session runner and the tools (scripted agent, fake photo).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import type { PanelLayout, Product, RoofMeasurement } from '@roofit/contracts';
import { toLocal } from '@roofit/roof-geometry';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { buildRefinementContext, layoutImpact, overviewFrame } from '../../src/ai/refiner/context';
import { overlaySvg } from '../../src/ai/refiner/overlay';
import { kickoffContent, MAX_ZOOMS, refineRoof, refinerTools } from '../../src/ai/refiner/refiner';
import { runAgentSession } from '../../src/ai/refiner/session';
import { convertSubmission, SubmissionError } from '../../src/ai/refiner/submission';
import { roofModelFromMeasurement } from '../../src/modules/layouts/roof-model';
import {
  createMaaametOrthophoto,
  frameAround,
  fromPixel,
  getMapUrl,
  ImageryError,
  toPixel,
} from '../../src/providers/imagery/orthophoto';
import { fakeImagery, fakeSessions, idle, toolUse, usage, zoomThenSubmit } from '../helpers/fake-agent';

const require = createRequire(import.meta.url);
const fixture = <T>(rel: string): T =>
  JSON.parse(readFileSync(require.resolve(`@roofit/contracts/fixtures/${rel}`), 'utf8')) as T;
const measurement = fixture<RoofMeasurement>('measurements/pilliroo-11.json');
const layout = fixture<PanelLayout>('layouts/pilliroo-11.json');
const product = fixture<Product[]>('products.json').find((p) => p.id === layout.productId)!;
const model = roofModelFromMeasurement(measurement);
const input = { measurement, model, layout: { layout, product } };

const RUN = {
  agentId: 'agent_x',
  environmentId: 'env_x',
  budgetCents: 300,
  timeoutMs: 5_000,
  title: 't',
  metadata: { requestId: 'r' },
};

/** Overview pixel box around a facet's centroid, `half` pixels each way. */
function boxAt(facetId: string, half = 12): [number, number, number, number] {
  const frame = overviewFrame(measurement);
  const ring = measurement.facets.find((f) => f.id === facetId)!.polygon.coordinates[0]!.slice(0, -1);
  const pts = ring.map((p) => toPixel(frame, toLocal(p)));
  const cx = pts.reduce((s, p) => s + p.px, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.py, 0) / pts.length;
  return [cx - half, cy - half, cx + half, cy + half];
}

const submission = (over: Record<string, unknown> = {}) => ({
  summary: 'Tahul F2 on korsten.',
  confidence: 0.8,
  imageOffsetPx: [0, 0],
  obstacles: [
    {
      type: 'chimney',
      box: boxAt('F2'),
      facetId: null,
      heightM: 1,
      confidence: 0.9,
      evidence: 'Korsten, vari loodes.',
    },
  ],
  facetFindings: [{ facetId: 'F1', kind: 'shaded', confidence: 0.5, evidence: 'Puude vari.' }],
  ...over,
});

describe('orthophoto frames and the WMS request', () => {
  it('square pixels, at most maxPx, never finer than minMPerPx; pixel ↔ EPSG:3301 round trip', () => {
    const frame = frameAround(
      [
        { x: 533480, y: 6469570 },
        { x: 533500, y: 6469585 },
      ],
      { marginM: 5, maxPx: 1024, minMPerPx: 0.04 },
    );
    expect(frame.mPerPx).toBe(0.04);
    expect(frame.widthPx).toBe(750); // 30 m / 0.04
    expect(frame.heightPx).toBe(625); // 25 m / 0.04
    const p = { x: 533490.5, y: 6469577.25 };
    const back = fromPixel(frame, toPixel(frame, p).px, toPixel(frame, p).py);
    expect(back.x).toBeCloseTo(p.x, 9);
    expect(back.y).toBeCloseTo(p.y, 9);
    expect(toPixel(frame, { x: frame.bbox.minX, y: frame.bbox.maxY })).toEqual({ px: 0, py: 0 });

    const big = frameAround(
      [
        { x: 0, y: 0 },
        { x: 200, y: 50 },
      ],
      { marginM: 0, maxPx: 1000, minMPerPx: 0.04 },
    );
    expect(big.widthPx).toBe(1000);
    expect(big.mPerPx).toBeCloseTo(0.2);
  });

  it('GetMap asks for EESTIFOTO in EPSG:3301 with the northing first (WMS 1.3.0)', () => {
    const frame = {
      bbox: { minX: 533467, minY: 6469560, maxX: 533507, maxY: 6469596 },
      widthPx: 500,
      heightPx: 450,
      mPerPx: 0.08,
    };
    const url = new URL(getMapUrl('https://kaart.maaamet.ee/wms/fotokaart', frame));
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      VERSION: '1.3.0',
      REQUEST: 'GetMap',
      LAYERS: 'EESTIFOTO',
      CRS: 'EPSG:3301',
      BBOX: '6469560.00,533467.00,6469596.00,533507.00',
      WIDTH: '500',
      HEIGHT: '450',
      FORMAT: 'image/jpeg',
    });
    // AI-1.1: the height layer, same frame, PNG (transparent below 2 m)
    const heights = new URL(getMapUrl('https://kaart.maaamet.ee/wms/fotokaart', frame, 'nDSM'));
    expect(Object.fromEntries(heights.searchParams)).toMatchObject({
      LAYERS: 'nDSM',
      FORMAT: 'image/png',
      BBOX: '6469560.00,533467.00,6469596.00,533507.00',
    });
  });

  it('a WMS service exception (200 + XML) and a timeout are errors, an image is returned', async () => {
    const frame = overviewFrame(measurement);
    const xml = createMaaametOrthophoto({
      fetch: async () =>
        new Response('<ServiceExceptionReport/>', { headers: { 'content-type': 'text/xml' } }),
    });
    await expect(xml.fetch(frame)).rejects.toBeInstanceOf(ImageryError);
    const slow = createMaaametOrthophoto({
      timeoutMs: 20,
      fetch: (_url, init) =>
        new Promise((_r, reject) =>
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
    });
    await expect(slow.fetch(frame)).rejects.toThrow(/timed out/);
    const ok = createMaaametOrthophoto({
      fetch: async () =>
        new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { 'content-type': 'image/jpeg' } }),
    });
    expect((await ok.fetch(frame)).length).toBe(3);
  });
});

describe('what the agent sees', () => {
  it('all three images have the overview size; the model text lists every facet in overview pixels', async () => {
    const imagery = fakeImagery();
    const ctx = await buildRefinementContext(input, imagery);
    for (const img of [ctx.images.clean, ctx.images.annotated, ctx.images.heights!]) {
      const meta = await sharp(img).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', ctx.frame.widthPx, ctx.frame.heightPx]);
    }
    expect(ctx.frame.mPerPx).toBe(0.04);
    for (const f of measurement.facets) expect(ctx.text).toContain(`- ${f.id}: ${f.orientation}`);
    expect(ctx.text).toContain('58 panels'); // F2
    expect(ctx.text).toContain('no panels (NORTH_FACING)'); // F1
    expect(ctx.text).toContain('Current layout: 74 ×');
    expect(ctx.text).toContain('Height map (image 3)');
    expect(ctx.text).toContain('dark green 2–6 m');
    // no personal data in what is sent
    expect(ctx.text).not.toMatch(/Pilliroo|@|Tammiste/);
  });

  it('without the height layer (failed or not offered) the review goes on with two images', async () => {
    for (const heights of ['fail', 'none'] as const) {
      const ctx = await buildRefinementContext(input, fakeImagery({ heights }));
      expect(ctx.images.heights, heights).toBeNull();
      expect(ctx.text).toContain('Height map: not available');
      expect(kickoffContent(ctx).map((c) => c.type)).toEqual(['text', 'image', 'image', 'text']);
    }
  });

  it('customer photos come with the photo guide notes (CC-10) when there are any', async () => {
    const ctx = await buildRefinementContext(input, fakeImagery({ heights: 'none' }));
    const photo = Buffer.from([0xff, 0xd8, 0xff]);
    const content = kickoffContent(ctx, [photo, photo], ['south wall (faces 180°), straight on', null]);
    expect(content.map((c) => c.type)).toEqual([
      'text',
      'image',
      'image',
      'text',
      'text',
      'text',
      'image',
      'image',
    ]);
    const notes = content[5] as { text: string };
    expect(notes.text).toContain('- kliendi foto 1: south wall (faces 180°), straight on');
    expect(notes.text).not.toContain('kliendi foto 2');
    // no notes at all: no extra text block
    expect(kickoffContent(ctx, [photo], [null]).map((c) => c.type)).toEqual([
      'text',
      'image',
      'image',
      'text',
      'text',
      'image',
    ]);
  });

  it('oblique aerial photos (AI-1.2) come last, numbered after the customer photos, one note each', async () => {
    const ctx = await buildRefinementContext(input, fakeImagery({ heights: 'none' }));
    const photo = Buffer.from([0xff, 0xd8, 0xff]);
    const content = kickoffContent(ctx, [photo], [null], {
      images: [photo, photo],
      notes: ['taken 2024-05-08, camera looks toward 245°', 'taken 2023-04-14, camera looks toward 65°'],
    });
    expect(content.map((c) => c.type)).toEqual([
      'text',
      'image',
      'image',
      'text',
      'text',
      'image',
      'text',
      'image',
      'image',
    ]);
    const intro = (content[6] as { text: string }).text;
    // overview 1, overlay 2, customer photo 3 → oblique 4–5
    expect(intro).toMatch(/^Images 4–5 are oblique aerial photos of the same house by Maa- ja Ruumiamet/);
    expect(intro).toContain('- kaldaerofoto 1: taken 2024-05-08, camera looks toward 245°');
    expect(intro).toContain('- kaldaerofoto 2: taken 2023-04-14');
    expect(intro).toContain('placed on image 1');
    // none: nothing added
    expect(kickoffContent(ctx, [], [], { images: [], notes: [] })).toHaveLength(4);
  });

  it('the overlay labels facets and obstacles and draws a ruler in overview pixels', () => {
    const frame = overviewFrame(measurement);
    const svg = overlaySvg(
      frame,
      [
        {
          id: 'F2',
          kind: 'facet',
          ring: [
            { x: 533480, y: 6469570 },
            { x: 533485, y: 6469570 },
            { x: 533485, y: 6469575 },
          ],
        },
      ],
      {
        ruler: { originPx: 0, originPy: 0, scale: 1 },
      },
    );
    expect(svg).toContain('>F2</text>');
    expect(svg).toContain('>100</text>');
    expect(svg).toContain(`width="${frame.widthPx}"`);
  });
});

describe('the agent answer (submit_refinement)', () => {
  const frame = overviewFrame(measurement);

  it('a box becomes a WGS84 polygon on the facet under it; the image offset moves it back', () => {
    const s = convertSubmission(submission(), { frame, facets: model.facets });
    expect(s.obstacles).toHaveLength(1);
    const o = s.obstacles[0]!;
    expect(o).toMatchObject({ id: 'AI1', type: 'chimney', facetId: 'F2', heightM: 1, confidence: 0.9 });
    expect(o.polygon.coordinates[0]).toHaveLength(5);
    // 24 px × 0.04 m = 0.96 m square
    const ring = s.localRings[0]!;
    expect(Math.max(...ring.map((p) => p.x)) - Math.min(...ring.map((p) => p.x))).toBeCloseTo(0.96, 6);

    const shifted = convertSubmission(submission({ imageOffsetPx: [25, -50] }), {
      frame,
      facets: model.facets,
    });
    const a = s.localRings[0]![0]!;
    const b = shifted.localRings[0]![0]!;
    expect(b.x - a.x).toBeCloseTo(-1, 6); // 25 px to the right in the photo = 1 m east of the model
    expect(b.y - a.y).toBeCloseTo(-2, 6); // 50 px up in the photo = 2 m north of the model
  });

  it('rejects unknown facets, boxes outside the image and schema errors with fixable messages', () => {
    const bad = submission({
      obstacles: [
        { type: 'chimney', box: [5000, 5000, 5010, 5010], confidence: 0.5, evidence: 'x' },
        { type: 'vent', box: boxAt('F2'), facetId: 'F9', confidence: 0.5, evidence: 'x' },
      ],
      facetFindings: [{ facetId: 'F7', kind: 'shaded', confidence: 0.5, evidence: 'x' }],
    });
    try {
      convertSubmission(bad, { frame, facets: model.facets });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(SubmissionError);
      expect((err as SubmissionError).issues).toEqual([
        expect.stringMatching(/^obstacles\.0\.box: outside/),
        'obstacles.1.facetId: unknown facet F9',
        'facetFindings.0.facetId: unknown facet F7',
      ]);
    }
    expect(() => convertSubmission({ summary: '' }, { frame, facets: model.facets })).toThrow(
      SubmissionError,
    );
  });

  it('layout impact: a chimney on F2 costs panels; nothing changes the stored layout', () => {
    const s = convertSubmission(submission(), { frame, facets: model.facets });
    const impact = layoutImpact(input, [{ type: 'chimney', ring: s.localRings[0]!, heightM: 1 }])!;
    expect(impact.panelCountBefore).toBe(74);
    expect(impact.panelCountAfter).toBeLessThan(74);
    expect(impact.kwpAfter).toBeLessThan(impact.kwpBefore);
    expect(layout.totals.panelCount).toBe(74);
    expect(layoutImpact({ model, layout: null }, [])).toBeNull();
  });
});

describe('the session runner (scripted Managed Agents session)', () => {
  it('stream first, kickoff with both images, answers each tool call once, archives, reports cost', async () => {
    const imagery = fakeImagery();
    const ctx = await buildRefinementContext(input, imagery);
    const api = fakeSessions(zoomThenSubmit(submission()), { listCostCents: 57 });
    const result = await refineRoof(api, ctx, imagery, RUN);

    expect(api.created[0]).toMatchObject({
      agent: 'agent_x',
      environment_id: 'env_x',
      budget: { type: 'limit', max_list_cost: { amount: '300', currency: 'USD' } },
      metadata: { requestId: 'r' },
    });
    const kickoff = api.sent[0] as { type: string; content: { type: string }[] };
    expect(kickoff.type).toBe('user.message');
    expect(kickoff.content.map((c) => c.type)).toEqual(['text', 'image', 'image', 'image', 'text']);
    const results = api.sent.filter((e) => e.type === 'user.custom_tool_result') as {
      content: { type: string }[];
      is_error: boolean;
    }[];
    expect(results).toHaveLength(2);
    expect(results[0]!.content.map((c) => c.type)).toEqual(['text', 'image']); // zoom
    expect(results[1]!.is_error).toBe(false);
    expect(result).toMatchObject({ stopReason: 'end_turn', costUsd: 0.57, zooms: 1, sessionId: 'sesn_fake' });
    expect(result.submission?.obstacles[0]?.facetId).toBe('F2');
    expect(result.submission?.layoutImpact?.panelCountAfter).toBeLessThan(74);
    expect(api.archived).toEqual(['sesn_fake']);
    // the zoom fetched a finer image of the region
    expect(imagery.frames.at(-1)!.mPerPx).toBeLessThan(ctx.frame.mPerPx);
  });

  it('an invalid submission goes back as a tool error and the corrected one is accepted', async () => {
    const imagery = fakeImagery();
    const ctx = await buildRefinementContext(input, imagery);
    let tries = 0;
    const api = fakeSessions((sent) => {
      if (sent.type === 'user.message' || (sent.type === 'user.custom_tool_result' && sent.is_error)) {
        tries++;
        const s =
          tries === 1
            ? submission({ facetFindings: [{ facetId: 'X', kind: 'shaded', confidence: 1, evidence: 'x' }] })
            : submission();
        return [toolUse('submit_refinement', s), idle('requires_action')];
      }
      return [idle('end_turn')];
    });
    const result = await refineRoof(api, ctx, imagery, RUN);
    const results = api.sent.filter((e) => e.type === 'user.custom_tool_result') as {
      is_error: boolean;
      content: { text?: string }[];
    }[];
    expect(results.map((r) => r.is_error)).toEqual([true, false]);
    expect(results[0]!.content[0]!.text).toContain('unknown facet X');
    expect(result.submission).not.toBeNull();
  });

  it('a dropped stream is resumed from the history without answering a tool call twice', async () => {
    const imagery = fakeImagery();
    const ctx = await buildRefinementContext(input, imagery);
    const api = fakeSessions(zoomThenSubmit(submission()), { dropFirstStreamAfter: 0 });
    const result = await refineRoof(api, ctx, imagery, RUN);
    expect(api.streamsOpened).toBeGreaterThanOrEqual(2);
    const answered = api.sent.filter((e) => e.type === 'user.custom_tool_result') as {
      custom_tool_use_id: string;
    }[];
    expect(new Set(answered.map((a) => a.custom_tool_use_id)).size).toBe(answered.length);
    expect(result.stopReason).toBe('end_turn');
    expect(result.submission).not.toBeNull();
  });

  it('budget reached: stops without a submission; a silent session times out and is interrupted', async () => {
    const budget = fakeSessions((sent) =>
      sent.type === 'user.message' ? [usage(301), idle('budget_reached')] : [],
    );
    const r1 = await runAgentSession(budget, RUN, [{ type: 'text', text: 'x' }], async () => ({
      content: [],
    }));
    expect(r1).toMatchObject({ stopReason: 'budget_reached', listCostCents: 301 });

    const silent = fakeSessions(() => []);
    const r2 = await runAgentSession(
      silent,
      { ...RUN, timeoutMs: 50 },
      [{ type: 'text', text: 'x' }],
      async () => ({ content: [] }),
    );
    expect(r2.stopReason).toBe('timeout');
    expect(silent.sent.map((e) => e.type)).toEqual(['user.message', 'user.interrupt']);
  });

  it('zoom_image: at most MAX_ZOOMS, bad boxes are tool errors, tiny boxes grow to a readable crop', async () => {
    const imagery = fakeImagery();
    const ctx = await buildRefinementContext(input, imagery);
    const state = { zooms: 0, submission: null };
    const tool = refinerTools(ctx, imagery, state);
    expect((await tool('zoom_image', { box: [1, 2] })).isError).toBe(true);
    const tiny = await tool('zoom_image', { box: [200, 200, 205, 205] });
    expect(tiny.isError).toBeUndefined();
    expect(imagery.frames.at(-1)!.widthPx * imagery.frames.at(-1)!.mPerPx).toBeCloseTo(
      40 * ctx.frame.mPerPx,
      6,
    );
    for (let i = 1; i < MAX_ZOOMS; i++) await tool('zoom_image', { box: [0, 0, 100, 100] });
    expect((await tool('zoom_image', { box: [0, 0, 100, 100] })).isError).toBe(true);
    expect((await tool('nope', {})).isError).toBe(true);
  });
});

// What the AI refiner gets to see (AI-1): the orthophoto around the building, the same photo with
// the measured model drawn on it, the height-above-ground map of the same area (AI-1.1) and the model
// as text in overview-image pixels.
//
// Only public data leaves the API: the Maa- ja Ruumiamet orthophoto and the roof geometry (from
// public LOD2 data). No address, name or contact details are sent to the model.
import type {
  LayoutParams,
  PanelLayout as PanelLayoutDto,
  Product,
  RoofMeasurement as RoofMeasurementDto,
} from '@roofit/contracts';
import { geoJsonToRing, layoutPanels, type RoofModel, type Vec2 } from '@roofit/roof-geometry';
import {
  frameAround,
  HEIGHT_LEGEND,
  toPixel,
  type OrthophotoProvider,
  type PixelFrame,
} from '../../providers/imagery/orthophoto';
import { annotate, withRuler, type OverlayShape } from './overlay';

/** Overview image: building + margin, at most 1024 px, never finer than the photo (≈4 cm/px). */
export const OVERVIEW = { marginM: 6, maxPx: 1024, minMPerPx: 0.04 } as const;
const OVERVIEW_RULER = { originPx: 0, originPy: 0, scale: 1 };

export type RefinementInput = {
  measurement: RoofMeasurementDto;
  model: RoofModel;
  /** The current layout and its product; null when the request has none. */
  layout: { layout: PanelLayoutDto; product: Product } | null;
};

export type RefinementContext = RefinementInput & {
  frame: PixelFrame;
  shapes: OverlayShape[];
  /** `heights` is null when the height layer could not be fetched (the review goes on without it). */
  images: { clean: Buffer; annotated: Buffer; heights: Buffer | null };
  imagery: string;
  text: string;
};

const ringOf = (polygon: RoofMeasurementDto['facets'][number]['polygon']): Vec2[] =>
  geoJsonToRing(polygon).map(({ x, y }) => ({ x, y }));

/** Facet outlines and known obstacles, as drawn on the images. */
export function shapesOf(m: RoofMeasurementDto): OverlayShape[] {
  return [
    ...m.facets.map((f) => ({ id: f.id, kind: 'facet' as const, ring: ringOf(f.polygon) })),
    ...m.obstacles.map((o) => ({ id: o.id, kind: 'obstacle' as const, ring: ringOf(o.polygon) })),
  ];
}

/** The overview image: the footprint and every drawn shape, plus the margin. */
export function overviewFrame(m: RoofMeasurementDto, shapes: OverlayShape[] = shapesOf(m)): PixelFrame {
  return frameAround([...ringOf(m.building.footprint), ...shapes.flatMap((s) => s.ring)], OVERVIEW);
}

const px = (frame: PixelFrame, ring: readonly Vec2[]) =>
  ring.map((p) => {
    const { px: x, py: y } = toPixel(frame, p);
    return [Math.round(x), Math.round(y)];
  });

/** The model as the agent reads it: one line per facet and obstacle, outlines in overview pixels. */
export function describeModel(
  input: RefinementInput,
  frame: PixelFrame,
  imagery: string,
  hasHeights = false,
): string {
  const { measurement: m, layout } = input;
  const perFacet = new Map(layout?.layout.perFacet.map((f) => [f.facetId, f]) ?? []);
  const lines: string[] = [];
  lines.push(
    `Overview image: ${frame.widthPx}×${frame.heightPx} px, north up, ${frame.mPerPx.toFixed(3)} m per pixel (${(1 / frame.mPerPx).toFixed(0)} px = 1 m). Source: ${imagery}.`,
    hasHeights
      ? `Height map (image 3): height above ground, 1 m cells, same frame and ruler, model outlines in dark blue. Colours: ${HEIGHT_LEGEND}.`
      : 'Height map: not available for this review.',
    `Roof model source: ${m.source.provider} (quality ${m.source.quality}${m.source.capturedAt ? `, captured ${m.source.capturedAt}` : ''}).`,
    `Model warnings: ${m.warnings.map((w) => w.code).join(', ') || 'none'}.`,
    '',
    'Facets (yellow outlines). Outline = [x, y] overview pixels:',
  );
  for (const f of m.facets) {
    const l = perFacet.get(f.id);
    const panels = l
      ? l.excludedReason
        ? `no panels (${l.excludedReason})`
        : `${l.panelCount} panels`
      : 'no layout';
    lines.push(
      `- ${f.id}: ${f.orientation}, pitch ${f.pitchDeg.toFixed(1)}°, azimuth ${f.azimuthDeg.toFixed(0)}°, plan ${f.areaPlanM2.toFixed(1)} m², ${panels}. Outline ${JSON.stringify(px(frame, ringOf(f.polygon)))}`,
    );
  }
  lines.push('', 'Known obstacles (red dashed):');
  if (m.obstacles.length === 0) lines.push('- none');
  for (const o of m.obstacles) {
    lines.push(
      `- ${o.id}: ${o.type}, facet ${o.facetId ?? '-'}. Outline ${JSON.stringify(px(frame, ringOf(o.polygon)))}`,
    );
  }
  if (layout) {
    lines.push(
      '',
      `Current layout: ${layout.layout.totals.panelCount} × ${layout.product.name} (${layout.product.widthM} × ${layout.product.lengthM} m), ${layout.layout.totals.kwp} kWp. Obstacle clearance ${layout.layout.params.setbacks.obstacleM} m.`,
    );
  }
  return lines.join('\n');
}

export async function buildRefinementContext(
  input: RefinementInput,
  imagery: OrthophotoProvider,
): Promise<RefinementContext> {
  const shapes = shapesOf(input.measurement);
  const frame = overviewFrame(input.measurement, shapes);
  const [photo, rawHeights] = await Promise.all([
    imagery.fetch(frame),
    // the height map helps but is not required: a failure leaves it out
    imagery.heights ? imagery.heights(frame).catch(() => null) : Promise.resolve(null),
  ]);
  const [clean, annotated, heights] = await Promise.all([
    withRuler(photo, frame, OVERVIEW_RULER),
    annotate(photo, frame, shapes, { ruler: OVERVIEW_RULER }),
    rawHeights ? annotate(rawHeights, frame, shapes, { ruler: OVERVIEW_RULER, base: 'heights' }) : null,
  ]);
  return {
    ...input,
    frame,
    shapes,
    images: { clean, annotated, heights },
    imagery: imagery.attribution,
    text: describeModel(input, frame, imagery.attribution, heights !== null),
  };
}

type AddedObstacle = { type: RoofModel['obstacles'][number]['type']; ring: Vec2[]; heightM: number | null };

/**
 * The current layout laid out again with the agent's obstacles added (CC-9): what the AI-corrected
 * 3D view shows. Production per facet is scaled from the current layout's kWh per kWp (same facet,
 * same pitch and azimuth), so no estimator call is needed. Null without a current layout.
 */
export function refinedLayout(
  ctx: Pick<RefinementInput, 'model' | 'layout'>,
  added: AddedObstacle[],
): Omit<PanelLayoutDto, 'id' | 'createdAt'> | null {
  if (ctx.layout === null) return null;
  const { layout, product } = ctx.layout;
  const params: LayoutParams = layout.params;
  const model: RoofModel = {
    ...ctx.model,
    obstacles: [
      ...ctx.model.obstacles,
      ...added.map((o, i) => ({
        id: `AI${i + 1}`,
        type: o.type,
        footprint: o.ring.map((p) => ({ ...p, z: 0 })),
        heightM: o.heightM,
      })),
    ],
  };
  const after = layoutPanels(model, product, {
    setbacks: params.setbacks,
    mounting: params.mounting,
    includeFacetIds: params.includeFacetIds,
    minFacetAreaM2: params.minFacetAreaM2,
  });
  const yieldOf = new Map(
    layout.perFacet.map((pf) => [pf.facetId, pf.kwp > 0 ? pf.annualKwh / pf.kwp : null]),
  );
  const perFacet = after.perFacet.map((pf) => {
    const specific = yieldOf.get(pf.facetId);
    return { ...pf, annualKwh: specific == null ? pf.annualKwh : pf.kwp * specific };
  });
  return {
    ...after,
    perFacet,
    totals: { ...after.totals, annualKwh: perFacet.reduce((sum, pf) => sum + pf.annualKwh, 0) },
    production: layout.production,
  };
}

/**
 * Panels and kWp of the current layout with the agent's obstacles added. Not saved: shadow mode
 * only shows the employee what the suggestion would change.
 */
export function layoutImpact(
  ctx: Pick<RefinementInput, 'model' | 'layout'>,
  added: AddedObstacle[],
): { panelCountBefore: number; panelCountAfter: number; kwpBefore: number; kwpAfter: number } | null {
  const after = refinedLayout(ctx, added);
  if (ctx.layout === null || after === null) return null;
  const kw = (v: number) => Math.round(v * 1000) / 1000;
  return {
    panelCountBefore: ctx.layout.layout.totals.panelCount,
    panelCountAfter: after.totals.panelCount,
    kwpBefore: kw(ctx.layout.layout.totals.kwp),
    kwpAfter: kw(after.totals.kwp),
  };
}

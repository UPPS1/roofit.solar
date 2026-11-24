// One AI refinement (AI-1): show the agent the roof, let it zoom, take its submission.
//
// Tools run here, in the API process: `zoom_image` fetches a sharper crop of the orthophoto,
// `submit_refinement` validates and converts the answer and reports its effect on the layout.
import type {
  FacetFinding,
  PanelLayout,
  RefinementLayoutImpact,
  RefinementObstacle,
} from '@roofit/contracts';
import { frameForBbox, fromPixel, type OrthophotoProvider } from '../../providers/imagery/orthophoto';
import { layoutImpact, refinedLayout, type RefinementContext } from './context';
import { annotate } from './overlay';
import {
  runAgentSession,
  type KickoffContent,
  type RunOptions,
  type SessionsApi,
  type ToolHandler,
} from './session';
import { convertSubmission, SubmissionError } from './submission';

export const MAX_ZOOMS = 8;
/** Zoomed crops: up to 768 px, down to 2 cm per pixel (the WMS resamples). */
const ZOOM = { maxPx: 768, minMPerPx: 0.02 } as const;
const MIN_ZOOM_PX = 40;

export type RefinementResult = {
  sessionId: string;
  stopReason: string;
  costUsd: number | null;
  zooms: number;
  /** Null when the agent never made a valid submission. */
  submission: {
    summary: string;
    confidence: number;
    obstacles: RefinementObstacle[];
    facetFindings: FacetFinding[];
    layoutImpact: RefinementLayoutImpact | null;
    /** CC-9: the layout with the agent's obstacles (the AI-corrected 3D view). */
    refinedLayout: Omit<PanelLayout, 'id' | 'createdAt'> | null;
  } | null;
  errors: string[];
};

const image = (data: Buffer) =>
  ({
    type: 'image',
    source: { type: 'base64', media_type: 'image/jpeg', data: data.toString('base64') },
  }) as const;
const text = (t: string) => ({ type: 'text', text: t }) as const;

/**
 * The first user message: orthophoto, model overlay, height map (when there is one), model text.
 * Customer photos (CC-7) follow the model text; they carry no address or other details, only the
 * pixels (metadata was stripped on upload). With the photo guide (CC-10) each photo also has a note:
 * which side of the house it shows and how that was decided (never coordinates).
 * AI-1.2: sharp crops of Maa- ja Ruumiamet oblique aerial photos come last, one note each (date,
 * which way the camera looks, scale).
 */
export function kickoffContent(
  ctx: RefinementContext,
  customerPhotos: readonly Buffer[] = [],
  customerPhotoNotes: readonly (string | null)[] = [],
  oblique: ObliqueImages = NO_OBLIQUE,
): KickoffContent {
  const { clean, annotated, heights } = ctx.images;
  const n = customerPhotos.length;
  const first = heights ? 4 : 3; // image number of the first customer photo
  return [
    text(
      'Review this roof. Image 1 is the overview photo with a pixel ruler; image 2 is the same photo with the measured model drawn on it.' +
        (heights
          ? ' Image 3 is the height-above-ground map of the same area (legend in the text below).'
          : ''),
    ),
    image(clean),
    image(annotated),
    ...(heights ? [image(heights)] : []),
    text(ctx.text),
    ...(n === 0
      ? []
      : [
          text(
            n === 1
              ? `Image ${first} is a photo the customer took of their own roof (not to scale, not north-up). Refer to it as "kliendi foto 1".`
              : `Images ${first}–${first + n - 1} are photos the customer took of their own roof (not to scale, not north-up), newest first. Refer to them as "kliendi foto 1" … "kliendi foto ${n}".`,
          ),
          ...photoNotes(customerPhotoNotes.slice(0, n)),
          ...customerPhotos.map((p) => image(p)),
        ]),
    ...obliqueContent(oblique, first + n),
  ];
}

export type ObliqueImages = { images: readonly Buffer[]; notes: readonly string[] };
const NO_OBLIQUE: ObliqueImages = { images: [], notes: [] };

/** AI-1.2: the oblique crops, numbered from `first`. */
function obliqueContent(oblique: ObliqueImages, first: number) {
  const m = oblique.images.length;
  if (m === 0) return [];
  const range = m === 1 ? `Image ${first} is` : `Images ${first}–${first + m - 1} are`;
  const names = m === 1 ? '"kaldaerofoto 1"' : `"kaldaerofoto 1" … "kaldaerofoto ${m}"`;
  return [
    text(
      `${range} oblique aerial photos of the same house by Maa- ja Ruumiamet: sharp crops around the house, seen from the side at an angle (not to scale, not north-up). Refer to them as ${names}. ` +
        'They show the roof from the side, where chimneys, roof windows, dormers, vents, antennas and existing solar panels are much easier to see than from above. Use them to find and confirm such obstacles and to judge the roof covering and the eaves. ' +
        'The house is near the middle of each crop, neighbouring buildings may be in it too: match the house by its roof shape. A photo can be older than the model. Everything you report is still placed on image 1.\n' +
        oblique.notes
          .slice(0, m)
          .map((note, i) => `- kaldaerofoto ${i + 1}: ${note}`)
          .join('\n'),
    ),
    ...oblique.images.map((p) => image(p)),
  ];
}

/** CC-10: one text block with what the photo guide knows about each customer photo, if anything. */
function photoNotes(notes: readonly (string | null)[]) {
  const lines = notes.flatMap((note, i) => (note ? [`- kliendi foto ${i + 1}: ${note}`] : []));
  if (lines.length === 0) return [];
  return [
    text(
      'The customer used a photo guide that ties each photo to a side of the house (compass directions are where the wall faces, 0° = north). Use it to know which facets and walls a photo shows; the photo itself still decides what is there.\n' +
        lines.join('\n'),
    ),
  ];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** The tool handlers for one session; `state` collects the submission. */
export function refinerTools(
  ctx: RefinementContext,
  imagery: OrthophotoProvider,
  state: { zooms: number; submission: RefinementResult['submission'] },
): ToolHandler {
  return async (name, input) => {
    if (name === 'zoom_image') {
      if (state.zooms >= MAX_ZOOMS) {
        return {
          content: [text(`No zooms left (${MAX_ZOOMS} used). Submit your review now.`)],
          isError: true,
        };
      }
      const box = Array.isArray(input.box) ? input.box.map(Number) : [];
      if (box.length !== 4 || box.some((v) => !Number.isFinite(v))) {
        return { content: [text('box must be [x0, y0, x1, y1] in overview pixels')], isError: true };
      }
      const { widthPx: w, heightPx: h } = ctx.frame;
      let [x0, x1] = [clamp(Math.min(box[0]!, box[2]!), 0, w), clamp(Math.max(box[0]!, box[2]!), 0, w)];
      let [y0, y1] = [clamp(Math.min(box[1]!, box[3]!), 0, h), clamp(Math.max(box[1]!, box[3]!), 0, h)];
      // grow tiny regions around their centre so the crop stays readable
      if (x1 - x0 < MIN_ZOOM_PX) [x0, x1] = [(x0 + x1 - MIN_ZOOM_PX) / 2, (x0 + x1 + MIN_ZOOM_PX) / 2];
      if (y1 - y0 < MIN_ZOOM_PX) [y0, y1] = [(y0 + y1 - MIN_ZOOM_PX) / 2, (y0 + y1 + MIN_ZOOM_PX) / 2];
      const a = fromPixel(ctx.frame, x0, y1);
      const b = fromPixel(ctx.frame, x1, y0);
      const frame = frameForBbox({ minX: a.x, minY: a.y, maxX: b.x, maxY: b.y }, ZOOM);
      const photo = await imagery.fetch(frame);
      state.zooms++;
      const scale = frame.mPerPx / ctx.frame.mPerPx;
      const origin = {
        px: (frame.bbox.minX - ctx.frame.bbox.minX) / ctx.frame.mPerPx,
        py: (ctx.frame.bbox.maxY - frame.bbox.maxY) / ctx.frame.mPerPx,
      };
      const zoomed = await annotate(photo, frame, input.outlines === false ? [] : ctx.shapes, {
        ruler: { originPx: origin.px, originPy: origin.py, scale },
        lineWidth: 1.5,
      });
      return {
        content: [
          text(
            `Region x ${Math.round(origin.px)}–${Math.round(origin.px + frame.widthPx * scale)}, y ${Math.round(origin.py)}–${Math.round(origin.py + frame.heightPx * scale)} (overview pixels), ${(frame.mPerPx * 100).toFixed(1)} cm per pixel of this image. Ruler labels are overview pixels. Zooms left: ${MAX_ZOOMS - state.zooms}.`,
          ),
          image(zoomed),
        ],
      };
    }

    if (name === 'submit_refinement') {
      try {
        const s = convertSubmission(input, { frame: ctx.frame, facets: ctx.model.facets });
        const added = s.obstacles.map((o, i) => ({
          type: o.type,
          ring: s.localRings[i]!,
          heightM: o.heightM,
        }));
        const impact = layoutImpact(ctx, added);
        state.submission = {
          summary: s.summary,
          confidence: s.confidence,
          obstacles: s.obstacles,
          facetFindings: s.facetFindings,
          layoutImpact: impact,
          refinedLayout: refinedLayout(ctx, added),
        };
        const effect = impact
          ? `Panels ${impact.panelCountBefore} → ${impact.panelCountAfter}, ${impact.kwpBefore} → ${impact.kwpAfter} kWp.`
          : 'The request has no layout yet.';
        return {
          content: [
            text(
              `Saved: ${s.obstacles.length} obstacle(s), ${s.facetFindings.length} facet finding(s). ${effect} Done: end your turn.`,
            ),
          ],
        };
      } catch (err) {
        if (err instanceof SubmissionError) {
          return { content: [text(`Fix and submit again: ${err.issues.join('; ')}`)], isError: true };
        }
        throw err;
      }
    }

    return { content: [text(`Unknown tool ${name}`)], isError: true };
  };
}

export async function refineRoof(
  api: SessionsApi,
  ctx: RefinementContext,
  imagery: OrthophotoProvider,
  opts: RunOptions,
  customerPhotos: readonly Buffer[] = [],
  customerPhotoNotes: readonly (string | null)[] = [],
  oblique: ObliqueImages = NO_OBLIQUE,
): Promise<RefinementResult> {
  const state: { zooms: number; submission: RefinementResult['submission'] } = { zooms: 0, submission: null };
  const run = await runAgentSession(
    api,
    opts,
    kickoffContent(ctx, customerPhotos, customerPhotoNotes, oblique),
    refinerTools(ctx, imagery, state),
  );
  return {
    sessionId: run.sessionId,
    stopReason: run.stopReason,
    costUsd: run.listCostCents === null ? null : run.listCostCents / 100,
    zooms: state.zooms,
    submission: state.submission,
    errors: run.errors,
  };
}

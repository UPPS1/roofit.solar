// The agent's answer (`submit_refinement` tool input) → contract shapes (AI-1, CC-6).
//
// The agent works in overview-image pixels. An obstacle is a box where it appears in the photo;
// `imageOffsetPx` says how far the real roof in the photo is shifted from the drawn model outlines
// (the orthophoto leans, LOD2 and photo are from different years). Subtracting the offset moves the
// box into the model's frame before it becomes an EPSG:3301 / WGS84 polygon.
import type { FacetFinding, RefinementObstacle } from '@roofit/contracts';
import { linkObstacle, ringToGeoJson, type RoofFacetInput, type Vec2 } from '@roofit/roof-geometry';
import { z } from 'zod';
import { fromPixel, type PixelFrame } from '../../providers/imagery/orthophoto';

const OBSTACLE_TYPES = ['chimney', 'skylight', 'vent', 'dormer', 'other'] as const;
const FINDING_KINDS = ['not_visible', 'shape_mismatch', 'shaded', 'existing_panels', 'other'] as const;
const unit = z.number().min(0).max(1);
const text = z.string().trim().min(1).max(600);

export const submissionSchema = z.object({
  summary: z.string().trim().min(1).max(1200),
  confidence: unit,
  imageOffsetPx: z.tuple([z.number(), z.number()]).nullish(),
  obstacles: z
    .array(
      z.object({
        type: z.enum(OBSTACLE_TYPES),
        box: z.tuple([z.number(), z.number(), z.number(), z.number()]),
        facetId: z.string().nullish(),
        heightM: z.number().min(0).max(10).nullish(),
        confidence: unit,
        evidence: text,
      }),
    )
    .max(40),
  facetFindings: z
    .array(z.object({ facetId: z.string(), kind: z.enum(FINDING_KINDS), confidence: unit, evidence: text }))
    .max(40),
});

export type Submission = z.infer<typeof submissionSchema>;

/** JSON Schema of the tool input, kept next to the zod schema it mirrors. */
export const SUBMISSION_INPUT_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description:
        'Estonian, 1–3 sentences for a Roofit employee: does the model match the photo, what is missing, what to check on site.',
    },
    confidence: {
      type: 'number',
      minimum: 0,
      maximum: 1,
      description: 'How sure you are about the review as a whole (image quality, shadows, trees).',
    },
    imageOffsetPx: {
      type: 'array',
      items: { type: 'number' },
      minItems: 2,
      maxItems: 2,
      description:
        '[dx, dy] in overview pixels: where the real roof appears in the photo relative to the yellow outlines (photo minus outline). [0, 0] when they line up.',
    },
    obstacles: {
      type: 'array',
      description: 'Roof obstacles visible in the photo that are NOT already drawn as red dashed boxes.',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: [...OBSTACLE_TYPES] },
          box: {
            type: 'array',
            items: { type: 'number' },
            minItems: 4,
            maxItems: 4,
            description:
              '[x0, y0, x1, y1] in overview pixels, tight around the obstacle as it appears in the photo.',
          },
          facetId: { type: ['string', 'null'], description: 'Facet id from the outlines, or null.' },
          heightM: {
            type: ['number', 'null'],
            description: 'Height above the roof surface if you can judge it.',
          },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          evidence: { type: 'string', description: 'Estonian: what you saw (shape, colour, shadow).' },
        },
        required: ['type', 'box', 'confidence', 'evidence'],
      },
    },
    facetFindings: {
      type: 'array',
      description: 'Facets that do not match the photo or need a note for the employee.',
      items: {
        type: 'object',
        properties: {
          facetId: { type: 'string' },
          kind: { type: 'string', enum: [...FINDING_KINDS] },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          evidence: { type: 'string', description: 'Estonian.' },
        },
        required: ['facetId', 'kind', 'confidence', 'evidence'],
      },
    },
  },
  required: ['summary', 'confidence', 'obstacles', 'facetFindings'],
} as const;

export type ConvertedSubmission = {
  summary: string;
  confidence: number;
  obstacles: RefinementObstacle[];
  facetFindings: FacetFinding[];
  /** Obstacle rings in EPSG:3301 (same order as `obstacles`), for the layout impact. */
  localRings: Vec2[][];
};

export class SubmissionError extends Error {
  constructor(readonly issues: string[]) {
    super(issues.join('; '));
    this.name = 'SubmissionError';
  }
}

const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits;

/**
 * Validates the tool input and converts it. Throws `SubmissionError` with messages the agent can
 * act on (sent back as the tool error).
 */
export function convertSubmission(
  input: unknown,
  ctx: { frame: PixelFrame; facets: readonly RoofFacetInput[] },
): ConvertedSubmission {
  const parsed = submissionSchema.safeParse(input);
  if (!parsed.success) {
    throw new SubmissionError(parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`));
  }
  const s = parsed.data;
  const facetIds = new Set(ctx.facets.map((f) => f.id));
  const issues: string[] = [];
  const [dx, dy] = s.imageOffsetPx ?? [0, 0];
  const { widthPx, heightPx } = ctx.frame;

  const obstacles: RefinementObstacle[] = [];
  const localRings: Vec2[][] = [];
  s.obstacles.forEach((o, i) => {
    const [x0, y0, x1, y1] = o.box;
    const [left, right] = [Math.min(x0, x1), Math.max(x0, x1)];
    const [top, bottom] = [Math.min(y0, y1), Math.max(y0, y1)];
    if (right - left < 1 || bottom - top < 1) issues.push(`obstacles.${i}.box: needs a width and a height`);
    if (right < 0 || left > widthPx || bottom < 0 || top > heightPx) {
      issues.push(`obstacles.${i}.box: outside the ${widthPx}×${heightPx} overview image`);
    }
    if (o.facetId != null && !facetIds.has(o.facetId)) {
      issues.push(`obstacles.${i}.facetId: unknown facet ${o.facetId}`);
    }
    // photo position → model position (ringToGeoJson makes the ring counter-clockwise)
    const corners: [number, number][] = [
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
    ];
    const ring = corners.map(([px, py]) => fromPixel(ctx.frame, px - dx, py - dy));
    localRings.push(ring);
    obstacles.push({
      id: `AI${i + 1}`,
      type: o.type,
      polygon: ringToGeoJson(ring),
      facetId: o.facetId ?? linkObstacle(ring, ctx.facets),
      heightM: o.heightM ?? null,
      confidence: round(o.confidence, 2),
      evidence: o.evidence,
    });
  });

  s.facetFindings.forEach((f, i) => {
    if (!facetIds.has(f.facetId)) issues.push(`facetFindings.${i}.facetId: unknown facet ${f.facetId}`);
  });
  if (issues.length > 0) throw new SubmissionError(issues);

  return {
    summary: s.summary,
    confidence: round(s.confidence, 2),
    obstacles,
    facetFindings: s.facetFindings.map((f) => ({ ...f, confidence: round(f.confidence, 2) })),
    localRings,
  };
}

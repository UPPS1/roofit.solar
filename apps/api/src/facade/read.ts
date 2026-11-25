import Anthropic from '@anthropic-ai/sdk';
import sharp from 'sharp';
import { AGENT_MODEL } from '../ai/refiner/agent-config';
import { UpstreamError } from '../errors';
import { applyGuess, type ApplyContext, type FacadeGuess } from './apply';
import type { WallQuad } from './rectify';
import type { FacadeAppearance, FacadeImageKind, FacadeWall } from './types';
import { facingLabel } from './walls';

const SYSTEM = `You look at photos of one house and return JSON only.
Photos may show the facade, the roof, or both. Use only what is actually visible: wall colour, roof colour, eave overhang, windows, doors and a shelter that is clearly separate from the main roof.
The 3D model already has the walls and the roof in metres. You do not invent metres and you do not change the roof size or the panel layout.
For each photo, mark a wall only when its four corners are visible: groundLeft, groundRight, eaveRight, eaveLeft, in that photo's pixels. Origin is the top-left, x grows right, y grows down. If a corner is hidden, omit the whole quad for that wall. Do not guess a corner.
Openings on a marked wall are pixel boxes {kind, x, y, w, h}: x,y is the top-left, w and h are width and height. kind is "window" or "door". List every window and door you can see on that wall, including a row of windows behind a porch. An empty openings list is only for a wall the photo does not show.
A window in the triangular gable, above the eave, is not a pixel box on the rectangle. Put it on the walls array with gable: true. centerAlong and width are fractions of the gable base.
When a porch or veranda projects past a wall, you must add "porch": {"wallId":"...","centerAlong":0.5,"width":0.9,"depthM":2,"heightM":2.5}. If the porch runs along the wall, width is close to 1. depthM is how far the porch roof sticks out. heightM is the porch roof above the ground. On the wall behind it, every glazed bay is its own window or door — a row, not one opening. A separate entrance canopy on a gable end is a second porch, narrower. Set open true only when that wall itself is not solid.
eaveOuter is the outer edge of the eave soffit in that photo, two pixel points, only when the overhang past the wall is visible. Omit it otherwise.
roofLeft and roofRight are where the roof ends past the wall's left and right corner: the outer tip of the roof edge (fascia or gutter end) at about eave height, beside the corner, in that photo's pixels. Facing a gable, they are the two eave tips sticking out left and right of the wall; facing a long side, they are the verge ends past the gable walls. Mark one only when both that roof end and that wall corner are visible. Omit it otherwise.
shelter on a wall is the canopy where it meets that wall, a pixel box, only when you can see it.
When you cannot see the corners, fall back to fractions of the wall on the walls array: centerAlong and width of the wall's width, sill and height of its height up to the eave. A door has sill 0. Gable windows use gable: true instead of sitting on that rectangle.
The last image, when present, is an orthophoto with north up. Mark shelters only on that image, as pixel boxes. Do not place wall corners on the orthophoto. Do not mark a shelter that is already the main roof.
eaveOverhangM is a single fallback in metres, from 0 to 1.2, only when no per-wall eaveOuter is visible. Use 0 rather than a typical overhang.
Do not mention people, faces, license plates, house numbers, or street names.
If a photo is dark, oblique, partial, or low quality, still answer and set confidence between 0.15 and 0.4.
confidence is 0 to 1 for the whole reading.
summaryEt is one or two sentences in Estonian for the homeowner. No addresses and no people.
Reply with one JSON object and no markdown.`;

function wallLines(walls: FacadeWall[]): string {
  return walls
    .map(
      (w) =>
        `${w.id}: faces ${facingLabel(w.facingDeg)} (outward ${w.facingDeg}°, 0 is north, clockwise), ${w.lengthM} m wide, ${w.heightM} m to the eave`,
    )
    .join('\n');
}

function extractJson(text: string): FacadeGuess {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced?.[1] ?? text;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('model returned no JSON object');
  return JSON.parse(raw.slice(start, end + 1)) as FacadeGuess;
}

function safeMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : 'facade read failed';
  return msg.replace(/sk-ant-[A-Za-z0-9_-]+/g, '[key]').slice(0, 300);
}

export async function jpegSize(buf: Buffer): Promise<{ widthPx: number; heightPx: number }> {
  const meta = await sharp(buf).metadata();
  if (!meta.width || !meta.height) throw new Error('photo has no size');
  return { widthPx: meta.width, heightPx: meta.height };
}

const pt = (p: { x: number; y: number }) => `[${Math.round(p.x)},${Math.round(p.y)}]`;

/**
 * A3: an oblique aerial crop's line in the prompt: what it is, and the wall corners the camera pose
 * already gives, so the model only marks openings (or, when the pose is rough, checks the corners).
 */
export function obliqueNote(
  input: {
    imageNotes?: readonly (string | null | undefined)[];
    knownQuads?: readonly (Readonly<Record<string, WallQuad>> | null | undefined)[];
    trustKnown?: readonly (boolean | undefined)[];
  },
  i: number,
): string {
  const note = input.imageNotes?.[i];
  const quads = Object.entries(input.knownQuads?.[i] ?? {});
  if (!note && quads.length === 0) return '';
  const corners = quads
    .map(
      ([id, q]) =>
        `${id} groundLeft ${pt(q.groundLeft)} groundRight ${pt(q.groundRight)} eaveRight ${pt(q.eaveRight)} eaveLeft ${pt(q.eaveLeft)}`,
    )
    .join('; ');
  const how = input.trustKnown?.[i]
    ? "These corners are measured: use them as that wall's quad and mark its openings, eaveOuter and shelter in this photo's pixels."
    : 'These corners come from a rough camera pose and can be a few metres off: mark the corners yourself when you see them; otherwise they are used as they are.';
  return `${note ? ` — ${note}` : ''}${corners ? `. Wall corners on this photo: ${corners}. ${how}` : ''}`;
}

/** CC-10: what the photo guide says about photo `i`, as a suffix of its line in the prompt. */
export function guideNote(
  input: { photoWalls?: readonly string[][]; photoNotes?: readonly (string | null)[] },
  i: number,
): string {
  const walls = input.photoWalls?.[i] ?? [];
  const note = input.photoNotes?.[i];
  if (walls.length === 0 && !note) return '';
  const shows = walls.length
    ? ` — the customer's photo guide says it shows wall ${walls.join(' and ')}`
    : ' —';
  return `${shows}${note ? ` (${note})` : ''}. Trust this for which wall it is unless the photo plainly shows another one.`;
}

export async function readFacade(input: {
  apiKey: string;
  images: Buffer[];
  walls: FacadeWall[];
  /** CC-10: per photo, the wall ids the customer's photo guide says it shows (may be empty). */
  photoWalls?: readonly string[][];
  /** CC-10: per photo, the guide's note (side, how far, how it was decided), or null. */
  photoNotes?: readonly (string | null)[];
  /** A3: per image, `customer` (default) or `oblique` (Maa- ja Ruumiamet crop). */
  imageKinds?: readonly (FacadeImageKind | undefined)[];
  /** A3: per image, what an oblique crop is (date, camera direction). */
  imageNotes?: readonly (string | null | undefined)[];
  /** A3: per image, wall corners known from the camera pose, by wall id. */
  knownQuads?: readonly (Readonly<Record<string, WallQuad>> | null | undefined)[];
  /** A3: per image, whether those corners are measured (pose corrected or fitted on the roof edges). */
  trustKnown?: readonly (boolean | undefined)[];
  orthophoto?: { jpeg: Buffer; widthPx: number; heightPx: number };
  context?: ApplyContext;
  model?: string;
}): Promise<FacadeAppearance> {
  const client = new Anthropic({ apiKey: input.apiKey });
  const sizes = await Promise.all(input.images.map((buf) => jpegSize(buf)));
  const sample = input.walls[0]?.id ?? 'S-1';
  const photoLines = sizes
    .map(
      (s, i) => `Photo ${i}: ${s.widthPx}×${s.heightPx} pixels${guideNote(input, i)}${obliqueNote(input, i)}`,
    )
    .join('\n');
  const orthoLine = input.orthophoto
    ? `\nOrthophoto: ${input.orthophoto.widthPx}×${input.orthophoto.heightPx} pixels, north up. This is the last image.`
    : '';
  const prompt = `Exterior walls of this house:\n${wallLines(input.walls)}\n\n${photoLines}${orthoLine}\n\nJSON shape:\n{"summaryEt":"","confidence":0.3,"wallColor":"#e6e1d6","roofColor":"#6b6560","eaveOverhangM":0,"photos":[{"index":0,"walls":[{"id":"${sample}","groundLeft":[0,0],"groundRight":[0,0],"eaveRight":[0,0],"eaveLeft":[0,0],"openings":[{"kind":"window","x":0,"y":0,"w":0,"h":0}],"eaveOuter":[[0,0],[0,0]],"roofLeft":[0,0],"roofRight":[0,0],"shelter":{"x":0,"y":0,"w":0,"h":0}}]}],"shelters":[{"wallId":"${sample}","x":0,"y":0,"w":0,"h":0,"heightM":2.4}],"porch":{"wallId":"${sample}","centerAlong":0.5,"width":0.8,"depthM":2,"heightM":2.5},"walls":[{"id":"${sample}","open":false,"openings":[{"kind":"window","centerAlong":0.3,"width":0.12,"sill":0.35,"height":0.22},{"kind":"window","gable":true,"centerAlong":0.5,"width":0.12,"sill":0,"height":0.2}]}]}\nOmit wallColor when no wall is visible, and omit roofColor when no roof is visible. Omit a quad, eaveOuter, roofLeft, roofRight or shelter you cannot see. Set open true only for a porch. Set eaveOverhangM to 0 when no overhang is visible. The walls array is the fraction fallback, plus every gable window.`;

  const content: Array<Anthropic.TextBlockParam | Anthropic.ImageBlockParam> = [
    { type: 'text', text: prompt },
  ];
  input.images.forEach((buf, i) => {
    const size = sizes[i]!;
    content.push({ type: 'text', text: `Photo ${i}, ${size.widthPx}×${size.heightPx}.` });
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: buf.toString('base64') },
    });
  });
  if (input.orthophoto) {
    content.push({
      type: 'text',
      text: `Orthophoto, north up, ${input.orthophoto.widthPx}×${input.orthophoto.heightPx}. Mark shelters here only.`,
    });
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: input.orthophoto.jpeg.toString('base64') },
    });
  }

  let text = '';
  try {
    const msg = await client.messages.create(
      {
        model: input.model ?? AGENT_MODEL,
        max_tokens: 8192,
        system: SYSTEM,
        messages: [{ role: 'user', content }],
      },
      { signal: AbortSignal.timeout(120_000) },
    );
    text = msg.content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');
  } catch (err) {
    const timedOut =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'APIConnectionTimeoutError');
    throw new UpstreamError(safeMessage(err), timedOut ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_ERROR');
  }

  try {
    const context: ApplyContext = {
      ...(input.context ?? {}),
      imageSizes: sizes,
      ...(input.imageKinds ? { imageKinds: [...input.imageKinds] } : {}),
      ...(input.knownQuads ? { knownQuads: [...input.knownQuads] } : {}),
      ...(input.trustKnown ? { trustKnown: [...input.trustKnown] } : {}),
    };
    return applyGuess(input.walls, extractJson(text), input.images.length, context);
  } catch (err) {
    throw new UpstreamError(safeMessage(err));
  }
}

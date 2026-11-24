// Roadmap A5: the AI counts windows and doors per wall, without geometry — a reference for the facade
// reader, which places openings on rectified walls. Not independent ground truth (an AI checks an AI),
// but a different task on the same photos: "how many can you see on this wall" instead of "where are
// they on the wall rectangle".
import Anthropic from '@anthropic-ai/sdk';
import { AGENT_MODEL } from '../ai/refiner/agent-config';
import { jpegSize } from './read';
import type { FacadeWall } from './types';
import { facingLabel } from './walls';

const SYSTEM = `You count windows and doors on the outside walls of one house and return JSON only.
You get the list of the house's walls (id, which way it faces, width and height) and photos of the house: customer photos taken from the ground and/or aerial photos taken from above at an angle.
For each wall, count the windows and the doors you can clearly see on that wall in any photo. Use the photo that shows the wall best; do not add the same window up twice from two photos. A glazed door counts as a door. A window in the gable triangle counts as a window. Skip roof windows and dormers (they are on the roof).
If no photo shows a wall well enough to count, set "seen": false for it and leave the counts at 0.
confidence is 0 to 1 per wall. Do not mention people, faces, license plates, house numbers or street names.
Reply with one JSON object and no markdown: {"walls":[{"id":"S-1","seen":true,"windows":0,"doors":0,"confidence":0.5,"photo":0}]}`;

export type WallCount = {
  id: string;
  seen: boolean;
  windows: number;
  doors: number;
  confidence: number;
  photo: number | null;
};

const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);

export function parseCounts(text: string, walls: readonly FacadeWall[]): WallCount[] {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced?.[1] ?? text;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('model returned no JSON object');
  const rows = (JSON.parse(raw.slice(start, end + 1)) as { walls?: unknown }).walls;
  const byId = new Map<string, Record<string, unknown>>();
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (row && typeof row === 'object' && typeof (row as { id?: unknown }).id === 'string') {
        byId.set((row as { id: string }).id, row as Record<string, unknown>);
      }
    }
  }
  return walls.map((w) => {
    const row = byId.get(w.id);
    const seen = row?.seen === true;
    return {
      id: w.id,
      seen,
      windows: seen ? int(row?.windows) : 0,
      doors: seen ? int(row?.doors) : 0,
      confidence: typeof row?.confidence === 'number' ? Math.min(1, Math.max(0, row.confidence)) : 0,
      photo: typeof row?.photo === 'number' ? row.photo : null,
    };
  });
}

export async function countOpenings(input: {
  apiKey: string;
  walls: readonly FacadeWall[];
  /** Photos with a short note each (what it is; for an aerial crop, which way the camera looks). */
  images: readonly { jpeg: Buffer; note: string }[];
  model?: string;
}): Promise<WallCount[]> {
  const client = new Anthropic({ apiKey: input.apiKey });
  const wallLines = input.walls
    .map(
      (w) =>
        `${w.id}: faces ${facingLabel(w.facingDeg)} (outward ${w.facingDeg}°, 0 is north, clockwise), ${w.lengthM} m wide, ${w.heightM} m to the eave`,
    )
    .join('\n');
  const content: Array<Anthropic.TextBlockParam | Anthropic.ImageBlockParam> = [
    { type: 'text', text: `Walls of this house:\n${wallLines}` },
  ];
  for (const [i, image] of input.images.entries()) {
    const size = await jpegSize(image.jpeg);
    content.push({ type: 'text', text: `Photo ${i}, ${size.widthPx}×${size.heightPx}: ${image.note}` });
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: image.jpeg.toString('base64') },
    });
  }
  const msg = await client.messages.create(
    {
      model: input.model ?? AGENT_MODEL,
      max_tokens: 4096,
      system: SYSTEM,
      messages: [{ role: 'user', content }],
    },
    { signal: AbortSignal.timeout(120_000) },
  );
  const text = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n');
  return parseCounts(text, input.walls);
}

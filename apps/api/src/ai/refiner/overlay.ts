// Draws the roof model on an orthophoto for the AI refiner (AI-1): facet outlines with their ids,
// known obstacles and a pixel ruler, so the agent can name facets and read positions off the image.
//
// Every image the agent sees is labelled in the coordinates of the overview image ("overview
// pixels"): a zoomed crop draws its ruler in overview pixels too, so the agent never has to convert.
// Labels are SVG text: the host needs a font (fontconfig), e.g. `fonts-dejavu-core` in Docker.
import type { Vec2 } from '@roofit/roof-geometry';
import sharp from 'sharp';
import { toPixel, type PixelFrame } from '../../providers/imagery/orthophoto';

export type OverlayShape = { id: string; kind: 'facet' | 'obstacle'; ring: readonly Vec2[] };

/** Where this image sits in the overview: overview pixel = origin + pixel × scale. */
export type RulerFrame = { originPx: number; originPy: number; scale: number };

const FACET = '#ffd400';
/** On the height map yellow is a height class, so outlines there are dark blue. */
const FACET_ON_HEIGHTS = '#1d3fbf';
const OBSTACLE = '#ff3b30';
const FONT = 'DejaVu Sans, Helvetica, Arial, sans-serif';

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
const n = (v: number) => v.toFixed(1);

function centroid(points: { px: number; py: number }[]): { px: number; py: number } {
  // area-weighted centroid; falls back to the vertex mean for degenerate rings
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    const q = points[(i + 1) % points.length]!;
    const cross = p.px * q.py - q.px * p.py;
    a += cross;
    cx += (p.px + q.px) * cross;
    cy += (p.py + q.py) * cross;
  }
  if (Math.abs(a) < 1e-6) {
    return {
      px: points.reduce((s, p) => s + p.px, 0) / points.length,
      py: points.reduce((s, p) => s + p.py, 0) / points.length,
    };
  }
  return { px: cx / (3 * a), py: cy / (3 * a) };
}

function label(text: string, x: number, y: number, size: number, color: string): string {
  const common = `x="${n(x)}" y="${n(y)}" font-family="${FONT}" font-size="${size}" font-weight="bold" text-anchor="middle" dominant-baseline="central"`;
  return (
    `<text ${common} fill="none" stroke="#000" stroke-width="${size / 4}" stroke-linejoin="round">${esc(text)}</text>` +
    `<text ${common} fill="${color}">${esc(text)}</text>`
  );
}

/** Tick marks along the top and left edges, labelled in overview pixels. */
function ruler(width: number, height: number, r: RulerFrame): string {
  const parts: string[] = [];
  const span = Math.max(width, height) * r.scale;
  const step = span > 600 ? 50 : span > 250 ? 25 : 10;
  const labelEvery = step * 2;
  const size = 11;
  const axis = (horizontal: boolean) => {
    const length = horizontal ? width : height;
    const origin = horizontal ? r.originPx : r.originPy;
    const first = Math.ceil(origin / step) * step;
    for (let v = first; (v - origin) / r.scale <= length; v += step) {
      const at = (v - origin) / r.scale;
      const major = v % labelEvery === 0;
      const len = major ? 10 : 5;
      parts.push(
        horizontal
          ? `<line x1="${n(at)}" y1="0" x2="${n(at)}" y2="${len}" stroke="#fff" stroke-width="1.5"/>`
          : `<line x1="0" y1="${n(at)}" x2="${len}" y2="${n(at)}" stroke="#fff" stroke-width="1.5"/>`,
      );
      if (major && at > 12 && at < length - 12) {
        parts.push(
          horizontal ? label(String(v), at, 18, size, '#fff') : label(String(v), 24, at, size, '#fff'),
        );
      }
    }
  };
  axis(true);
  axis(false);
  return parts.join('');
}

/** The SVG layer for `photo` (exported for tests). */
export type OverlayOptions = {
  ruler?: RulerFrame;
  labels?: boolean;
  lineWidth?: number;
  /** `heights`: the nDSM map (AI-1.1): white background, crisp 1 m cells, dark outlines. */
  base?: 'photo' | 'heights';
};

export function overlaySvg(
  frame: PixelFrame,
  shapes: readonly OverlayShape[],
  opts: OverlayOptions = {},
): string {
  const { widthPx: w, heightPx: h } = frame;
  const lineWidth = opts.lineWidth ?? 2;
  const body: string[] = [];
  const labels: string[] = [];
  for (const s of shapes) {
    const pts = s.ring.map((p) => toPixel(frame, p));
    if (pts.length < 2) continue;
    const color = s.kind === 'facet' ? (opts.base === 'heights' ? FACET_ON_HEIGHTS : FACET) : OBSTACLE;
    const dash = s.kind === 'obstacle' ? ` stroke-dasharray="${lineWidth * 3},${lineWidth * 2}"` : '';
    body.push(
      `<polygon points="${pts.map((p) => `${n(p.px)},${n(p.py)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="${lineWidth}" stroke-linejoin="round"${dash}/>`,
    );
    if (opts.labels !== false) {
      const c = centroid(pts);
      labels.push(label(s.id, c.px, c.py, s.kind === 'facet' ? 18 : 13, color));
    }
  }
  const rulerSvg = opts.ruler ? ruler(w, h, opts.ruler) : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body.join('')}${labels.join('')}${rulerSvg}</svg>`;
}

/** `photo` resized to the frame, with the overlay drawn on top. JPEG. */
export async function annotate(
  photo: Buffer,
  frame: PixelFrame,
  shapes: readonly OverlayShape[],
  opts: OverlayOptions = {},
): Promise<Buffer> {
  const svg = Buffer.from(overlaySvg(frame, shapes, opts));
  const heights = opts.base === 'heights';
  return sharp(photo)
    .flatten({ background: '#ffffff' })
    .resize(frame.widthPx, frame.heightPx, { fit: 'fill', kernel: heights ? 'nearest' : 'lanczos3' })
    .composite([{ input: svg, top: 0, left: 0 }])
    .jpeg({ quality: 88 })
    .toBuffer();
}

/** `photo` with only the ruler (no outlines), so nothing on the roof is hidden by a line. */
export function withRuler(photo: Buffer, frame: PixelFrame, r: RulerFrame): Promise<Buffer> {
  return annotate(photo, frame, [], { ruler: r });
}

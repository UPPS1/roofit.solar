// One GenericCityObject from katusealused_lod1 → plan ring in EPSG:3301.
import { roofOutline, type Xy } from './outline';

export type RoofedAreaRecord = {
  id: string;
  gmlId: string | null;
  ring: [number, number][];
  centerX: number;
  centerY: number;
  source: string;
};

function posList(text: string): { x: number; y: number; z: number }[] {
  const v = text.trim().split(/\s+/).map(Number);
  if (v.length < 9 || v.length % 3 !== 0 || v.some((n) => !Number.isFinite(n))) return [];
  const pts: { x: number; y: number; z: number }[] = [];
  // Land Board posList order is northing, easting, height.
  for (let i = 0; i < v.length; i += 3) {
    const p = { x: v[i + 1]!, y: v[i]!, z: v[i + 2]! };
    const last = pts[pts.length - 1];
    if (last && Math.hypot(last.x - p.x, last.y - p.y) < 0.01) continue;
    pts.push(p);
  }
  if (
    pts.length > 1 &&
    Math.hypot(pts[0]!.x - pts[pts.length - 1]!.x, pts[0]!.y - pts[pts.length - 1]!.y) < 0.01
  ) {
    pts.pop();
  }
  return pts;
}

/** Parses one `<gen:GenericCityObject>`. Returns null when it has no usable outline. */
export function parseRoofedArea(xml: string, source: string): RoofedAreaRecord | null {
  const gmlId = /<(?:[\w.-]+:)?GenericCityObject\s[^>]*?(?:[\w.-]+:)?id="([^"]+)"/.exec(xml)?.[1] ?? null;
  const name = /<(?:[\w.-]+:)?name>([^<]+)<\//.exec(xml)?.[1]?.trim() ?? null;
  const id =
    name && /^\d+$/.test(name) ? name : (gmlId?.replace(/^etak_/, '').replace(/_katusealused$/, '') ?? null);
  if (!id) return null;

  const faces: { ring: Xy[]; meanZ: number }[] = [];
  for (const match of xml.matchAll(/<(?:[\w.-]+:)?posList[^>]*>([^<]+)<\//g)) {
    const pts = posList(match[1] ?? '');
    if (pts.length < 3) continue;
    const meanZ = pts.reduce((s, p) => s + p.z, 0) / pts.length;
    faces.push({ ring: pts.map((p) => ({ x: p.x, y: p.y })), meanZ });
  }
  const outline = roofOutline(faces);
  if (!outline) return null;
  const centerX = outline.reduce((s, p) => s + p.x, 0) / outline.length;
  const centerY = outline.reduce((s, p) => s + p.y, 0) / outline.length;
  return {
    id,
    gmlId,
    ring: outline.map((p) => [p.x, p.y]),
    centerX,
    centerY,
    source,
  };
}

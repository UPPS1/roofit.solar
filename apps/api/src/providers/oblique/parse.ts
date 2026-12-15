// Parses the Fotoladu photo list (`etak.php?B=<lat>&L=<lon>`).
//
// Every photo is a call `pilt(id,image,istiled,rada,fw,fh,ax,ay,x1,y1,x2,y2,x3,y3,x4,y4,korgus,
// imagedata,tapsus,aeg,tyyp)` in an onclick attribute (checked 2026-11-23). The page's own viewer maps
// x1..y4 onto the image as bottom-right, top-right, top-left, bottom-left (it solves a homography to
// the unit square with that order), and we checked it on two photos of a test house: the footprint
// lands on the plot. Photos before 2017 have zeros there.
//
// The page is not an API. If its shape changes, this fails loudly (OBLIQUE_FORMAT_CHANGED) instead of
// returning an empty list, so a change is not mistaken for "no photos here".
import {
  ObliqueError,
  type GroundCorners,
  type LonLat,
  type ObliqueDirection,
  type ObliquePhoto,
} from './types';

/** The viewer function: its parameter list is the format we parse. */
const SIGNATURE =
  'function pilt(id,image,istiled,rada,fw,fh,ax,ay,x1,y1,x2,y2,x3,y3,x4,y4,korgus,imagedata,tapsus,aeg,tyyp)';

const NUM = String.raw`(-?\d+(?:\.\d+)?)`;
const CALL = new RegExp(
  String.raw`pilt\('(\d+)','([^']*)','(\d+)','([^']*)','(\d+)',(\d+),` +
    Array.from({ length: 10 }, () => NUM).join(',') +
    String.raw`,(\d+),(?:this\.getAttribute\('data-ImageLocAtts'\)|'[^']*'),(\d+),(\d{4}-\d{2}-\d{2}),(\d+)\)`,
  'g',
);

/** File and folder names go into URLs: only what Fotoladu uses. */
const IMAGE = /^[A-Za-z0-9_-]{1,80}$/;
const FOLDER = /^img\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+){0,3}$/;

function directionOf(image: string): ObliqueDirection {
  const m = /_(Forward|Backward|Left|Right|K1|K2)$/i.exec(image);
  return m ? (m[1]!.toLowerCase() as ObliqueDirection) : 'unknown';
}

const isLonLat = ([lon, lat]: LonLat) => lon > 20 && lon < 30 && lat > 57 && lat < 60.5;

function cornersOf(v: number[]): GroundCorners | null {
  if (v.every((n) => n === 0)) return null;
  const p = (i: number): LonLat => [v[2 * i]!, v[2 * i + 1]!];
  const [c1, c2, c3, c4] = [p(0), p(1), p(2), p(3)];
  if (![c1, c2, c3, c4].every(isLonLat)) return null;
  return { bottomRight: c1, topRight: c2, topLeft: c3, bottomLeft: c4 };
}

/** All photos on the page, once each, in page order (Fotoladu lists the newest first). */
export function parseFotoladuList(html: string): ObliquePhoto[] {
  if (!html.includes(SIGNATURE)) {
    throw new ObliqueError(
      'OBLIQUE_FORMAT_CHANGED',
      'Fotoladu page has no pilt() viewer with the known parameters',
    );
  }
  const photos = new Map<string, ObliquePhoto>();
  let calls = 0;
  for (const m of html.matchAll(CALL)) {
    calls += 1;
    const [, id, image, , folder, fw, fh] = m as unknown as string[];
    const numbers = m.slice(7, 17).map(Number);
    const [korgus, tapsus, aeg] = [m[17]!, m[18]!, m[19]!];
    if (photos.has(id!) || !IMAGE.test(image!) || !FOLDER.test(folder!)) continue;
    const widthPx = Number(fw);
    const heightPx = Number(fh);
    if (widthPx <= 0 || heightPx <= 0) continue;
    const groundCorners = cornersOf(numbers.slice(2));
    photos.set(id!, {
      id: id!,
      image: image!,
      folder: folder!,
      widthPx,
      heightPx,
      takenOn: aeg,
      flightAltitudeM: Number(korgus),
      direction: directionOf(image!),
      groundCorners,
      positionChecked: tapsus === '2' && groundCorners !== null,
    });
  }
  // calls in the page that the pattern did not read = the call changed shape
  const mentioned = html.split("pilt('").length - 1;
  if (mentioned > calls) {
    throw new ObliqueError(
      'OBLIQUE_FORMAT_CHANGED',
      `Fotoladu page has ${mentioned} photo calls, ${calls} in the known shape`,
    );
  }
  return [...photos.values()];
}

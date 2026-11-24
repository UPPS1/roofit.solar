// Roadmap A2, CC-14: the house crop of an oblique photo, with its camera pose — also when Fotoladu's
// ground corners put the house far off.
//
// 1. Crop around where the corners put the house (`houseBox`) and project the roof there.
// 2. If the roof lands mostly on vegetation, the house is not on the crop: the same (newest) photo
//    is cropped wider (`WIDE_MARGIN_M` all round), the roof is slid over that crop until its edges
//    fit and its inside is not green (`searchHouse`), and the house crop is taken again around the
//    place found. The pose starts from there and is refined on the roof edges as usual.
// 3. If the wide crop does not show the house either, the first crop stays with the corner pose.
import {
  MISSING_GREEN_SHARE,
  roofSamples,
  searchHouse,
  shiftPose,
  vegetationShare,
  visibleRoofSegments,
  type CameraPose,
  type HouseSearch,
  type RgbImage,
} from '@roofit/roof-geometry';
import sharp from 'sharp';
import type { FacetLike } from '../facade/walls';
import {
  fetchCrop,
  houseBox,
  type Crop,
  type LonLat,
  type ObliqueClient,
  type ObliquePhoto,
  type PhotoGeometry,
  type PixelBox,
} from '../providers/oblique';
import { cornerPose, originOf, poseForCrop, roofRings, type StoredPose } from './pose';

/** Margin of the wide crop the house is searched on: Fotoladu's corners can be 20 m and more off. */
export const WIDE_MARGIN_M = 45;

export type LocatedCrop = {
  crop: Crop;
  pose: (StoredPose & { candidate?: CameraPose }) | null;
  /** How the crop was found: where the corners put it, or by the search on a wide crop. */
  how: 'corners' | 'search' | 'not-found';
  /** Vegetation share inside the projected roof on the first crop (0–1). */
  greenShare: number;
  /** The search on the wide crop, when there was one. */
  search?: HouseSearch;
  /** The crop around where the corners put the house (the same as `crop` unless the search moved it). */
  first: Crop;
};

export async function rgbOf(jpeg: Buffer): Promise<RgbImage> {
  const { data, info } = await sharp(jpeg).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return {
    width: info.width,
    height: info.height,
    data: new Uint8Array(data.buffer, data.byteOffset, data.length),
  };
}

const shifted = (
  box: PixelBox,
  dx: number,
  dy: number,
  photo: Pick<ObliquePhoto, 'widthPx' | 'heightPx'>,
) => {
  const x = Math.max(0, Math.min(photo.widthPx - box.width, Math.round(box.x + dx)));
  const y = Math.max(0, Math.min(photo.heightPx - box.height, Math.round(box.y + dy)));
  return { ...box, x, y };
};

export async function locateHouseCrop(args: {
  client: ObliqueClient;
  photo: ObliquePhoto & { groundCorners: NonNullable<ObliquePhoto['groundCorners']> };
  geometry: PhotoGeometry;
  /** Wall ends of the house (lon, lat). */
  points: readonly LonLat[];
  heightM: number;
  facets: readonly FacetLike[];
  focalPx?: number | undefined;
  cameraHeightM?: number | undefined;
  keepCandidate?: boolean;
  /** A crop made before (the CLI keeps them in a folder); skips the first download. */
  firstCrop?: Crop;
  onWideCrop?: (crop: Crop) => void;
}): Promise<LocatedCrop | null> {
  const { photo } = args;
  const box = houseBox(photo, args.geometry, args.points, { heightM: args.heightM });
  if (!box) return null;
  const first = args.firstCrop ?? (await fetchCrop(args.client, photo, box));
  const poseArgs = {
    corners: photo.groundCorners,
    widthPx: photo.widthPx,
    heightPx: photo.heightPx,
    facets: args.facets,
    focalPx: args.focalPx,
    cameraHeightM: args.cameraHeightM,
    keepCandidate: args.keepCandidate,
  };
  const origin = originOf(args.facets);
  const start = cornerPose(photo.groundCorners, photo.widthPx, photo.heightPx, origin, {
    focalPx: args.focalPx,
    cameraHeightM: args.cameraHeightM,
  });
  const rings = roofRings(args.facets, origin);
  const view = (c: Crop) => ({ originX: c.box.x, originY: c.box.y, scale: c.scale });
  const samples = start ? roofSamples(rings, start, view(first)) : [];
  const greenShare = samples.length > 0 ? vegetationShare(await rgbOf(first.jpeg), samples) : 0;
  if (!start || samples.length === 0 || greenShare <= MISSING_GREEN_SHARE) {
    return {
      crop: first,
      pose: await poseForCrop({ ...poseArgs, crop: first }),
      how: 'corners',
      greenShare,
      first,
    };
  }

  // the roof is on vegetation: look for the house on a wide crop of the same photo
  const wideBox = houseBox(photo, args.geometry, args.points, {
    heightM: args.heightM,
    marginM: WIDE_MARGIN_M,
  });
  let search: HouseSearch | undefined;
  if (wideBox) {
    const wide = await fetchCrop(args.client, photo, wideBox);
    args.onWideCrop?.(wide);
    search = searchHouse(start, rings, visibleRoofSegments(rings, start), await rgbOf(wide.jpeg), view(wide));
    if (search.found) {
      const crop = await fetchCrop(args.client, photo, shifted(box, search.dx, search.dy, photo));
      const pose = await poseForCrop({
        ...poseArgs,
        crop,
        start: { pose: shiftPose(start, search.dx, search.dy), shiftPx: Math.hypot(search.dx, search.dy) },
      });
      return { crop, pose, how: 'search', greenShare, search, first };
    }
  }
  return {
    crop: first,
    pose: await poseForCrop({ ...poseArgs, crop: first }),
    how: 'not-found',
    greenShare,
    first,
    ...(search ? { search } : {}),
  };
}

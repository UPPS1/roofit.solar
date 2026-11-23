// Oblique aerial photos (roadmap A, ADR 0004). Fotoladu is the only source until Maa- ja Ruumiamet
// answers; a different source goes behind the same ObliqueClient.
export * from './types';
export { parseFotoladuList } from './parse';
export { photoGeometry, angleBetween, bearingDeg, type PhotoGeometry, type Px } from './geometry';
export {
  chooseForWalls,
  photosToDownload,
  usablePhotos,
  MAX_VIEW_ANGLE_DEG,
  type WallChoice,
  type WallCandidate,
  type WallLike,
  type ObliqueWarning,
} from './select';
export { createFotoladuClient, FOTOLADU_BASE_URL, type ObliqueClient } from './client';
export { fetchCrop, houseBox, tilePlan, fullLevel, type Crop, type PixelBox } from './crop';

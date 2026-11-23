// Maa- ja Ruumiamet oblique aerial photos (roadmap A, ADR 0004).
// Source: Fotoladu (https://fotoladu.maaruum.ee), an undocumented HTML page. Open data,
// attribution "Kaldaerofoto <date>, Maa- ja Ruumiamet".

export type LonLat = [number, number];

/** From the file name: multi-camera flights name the camera, the K1/K2 flights do not. */
export type ObliqueDirection = 'forward' | 'backward' | 'left' | 'right' | 'k1' | 'k2' | 'unknown';

/** The four image corners on the ground, in image order. */
export type GroundCorners = {
  topLeft: LonLat;
  topRight: LonLat;
  bottomRight: LonLat;
  bottomLeft: LonLat;
};

export type ObliquePhoto = {
  /** Fotoladu photo id. */
  id: string;
  /** File name without extension, e.g. `2024-05-03-16-06-54_K2`. */
  image: string;
  /** Folder of the file, e.g. `img/a7r3/2024-05/03`. */
  folder: string;
  /** Full-resolution size. */
  widthPx: number;
  heightPx: number;
  /** YYYY-MM-DD */
  takenOn: string;
  flightAltitudeM: number;
  direction: ObliqueDirection;
  /**
   * Where the image corners fall on the ground. Null when Fotoladu has none (photos before 2017
   * have zeros): such a photo cannot be placed without a person.
   */
  groundCorners: GroundCorners | null;
  /** Fotoladu marks the photo's position as checked (`tapsus` 2, from 2017 on). */
  positionChecked: boolean;
};

export const OBLIQUE_ATTRIBUTION = 'Maa- ja Ruumiamet';

/** Text shown next to the photo: "Kaldaerofoto 2024-05-03, Maa- ja Ruumiamet". */
export const obliqueCredit = (photo: Pick<ObliquePhoto, 'takenOn'>): string =>
  `Kaldaerofoto ${photo.takenOn}, ${OBLIQUE_ATTRIBUTION}`;

export type ObliqueErrorCode = 'OBLIQUE_UNAVAILABLE' | 'OBLIQUE_FORMAT_CHANGED';

export class ObliqueError extends Error {
  constructor(
    readonly code: ObliqueErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ObliqueError';
  }
}

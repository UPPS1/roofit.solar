// Trial facade appearance. LOD2 stays the measured roof; photos only tint and decorate it.
// This shape is duplicated in apps/web/src/features/customer/facade.ts (the route is outside OpenAPI).

export type FacadeAccuracy = 'measured' | 'approximate';

export type FacadeOpening = {
  kind: 'window' | 'door';
  /** 0–1 along the wall, from `start` toward `end`. */
  centerAlong: number;
  /** Fraction of the wall length. */
  width: number;
  /** Fraction of the wall height, from the ground. Doors are 0. */
  sill: number;
  /** Fraction of the wall height. */
  height: number;
  /** Window in the gable triangle, above the eave. */
  gable?: boolean;
};

/** One eave edge. `edgeKey` matches the 3D view: sorted `vertexKey`s joined by `|`. */
export type FacadeEave = {
  edgeKey: string;
  overhangM: number;
};

/** A canopy or porch roof attached to one wall. Plan size comes from the orthophoto. */
export type FacadeShelter = {
  wallId: string;
  edgeKey: string;
  /** 0–1 along the wall. */
  centerAlong: number;
  /** Fraction of the wall length. */
  width: number;
  depthM: number;
  /** Height of the shelter roof above the ground, where it meets the wall. */
  heightM: number;
};

export type FacadeWall = {
  id: string;
  start: [number, number];
  end: [number, number];
  lengthM: number;
  heightM: number;
  /** Outward compass: 0 = north, clockwise. */
  facingDeg: number;
  openings: FacadeOpening[];
  /** `measured` when a photo's four wall corners rectified onto this wall. */
  accuracy: FacadeAccuracy;
  /** The eave opens onto a porch: posts, not a solid wall. */
  open?: boolean;
  /**
   * Roadmap A3: which kinds of photo rectified onto this wall — the customer's (`customer`) or a
   * Maa- ja Ruumiamet oblique aerial photo (`oblique`). Missing = none (fractions or a guess).
   */
  sources?: FacadeImageKind[];
};

export type FacadeImageKind = 'customer' | 'oblique';

export type FacadeAppearance = {
  summary: string;
  /** 0–1. Low values still return a drawing. */
  confidence: number;
  note: string;
  wallColor: string;
  roofColor: string;
  /** Fallback when an edge has no measured overhang. */
  eaveOverhangM: number;
  eaves: FacadeEave[];
  shelters: FacadeShelter[];
  photoCount: number;
  walls: FacadeWall[];
};

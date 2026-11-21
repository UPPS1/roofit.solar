// Building source interface (BE-3.3). Implementation chosen with BUILDINGS (fixture | lod2).
import type { BuildingCandidate } from '@roofit/contracts';

export type BuildingProvider = {
  readonly name: string;
  /** Buildings whose footprint is within `radiusM` of the point, nearest first. */
  near(lat: number, lng: number, radiusM: number): Promise<BuildingCandidate[]>;
};

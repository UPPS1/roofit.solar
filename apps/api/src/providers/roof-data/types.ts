// Roof data source for the measure-roof job (BE-4.2; the real LOD2 pipeline arrives in BE-6.1).
import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';

/** A measurement and the layout computed from it, both without their database ids. */
export type RoofData = {
  measurement: Omit<RoofMeasurement, 'id' | 'measuredAt'> & { measuredAt?: string };
  layout: Omit<PanelLayout, 'id' | 'createdAt'> | null;
};

export type RoofDataProvider = {
  readonly name: string;
  /** null when the source has no roof data for this building (→ needs_manual_review, NO_ROOF_DATA). */
  measure(buildingId: string): Promise<RoofData | null>;
};

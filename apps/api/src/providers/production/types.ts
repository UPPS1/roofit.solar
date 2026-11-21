// Annual production estimate (BE-6.2, roof-measurements.md §3.5).
import type { PanelLayout } from '@roofit/contracts';

export type ProductionMethod = PanelLayout['production']['method'];

export type FacetProductionInput = {
  facetId: string;
  pitchDeg: number;
  /** Downslope direction, 0 = north, clockwise (AGENTS.md rule 6). */
  azimuthDeg: number;
  kwp: number;
};

/** Where the building is (WGS84) and what is installed on each facet. */
export type ProductionInput = { lat: number; lng: number; facets: FacetProductionInput[] };

export type ProductionResult = {
  method: ProductionMethod;
  /** kWh per year for each facet in the input (0 for a facet without panels). */
  perFacetKwh: Record<string, number>;
  /** Human-readable assumptions, shown with the result (`production.assumptions`). */
  assumptions: string;
};

export type ProductionEstimator = {
  readonly name: string;
  estimate(input: ProductionInput): Promise<ProductionResult>;
};

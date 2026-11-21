// Fixture data bundled into the mocks. JSON comes from `pnpm --filter @roofit/contracts fixtures:build`.
import type {
  AddressSuggestion,
  BuildingCandidate,
  PanelLayout,
  Product,
  RoofMeasurement,
  RoofRequestDetail,
  StaffUser,
} from '../generated/aliases';
import addressRoofsJson from '../../fixtures/address-roofs.json';
import addressesJson from '../../fixtures/addresses.json';
import buildingsJson from '../../fixtures/buildings.json';
import layoutFlat from '../../fixtures/layouts/flat-15x10.json';
import layoutGableChimney from '../../fixtures/layouts/gable-chimney.json';
import layoutGable from '../../fixtures/layouts/gable-10x8-30.json';
import layoutHip from '../../fixtures/layouts/hip-12x8-25.json';
import layoutL from '../../fixtures/layouts/l-shape-valley.json';
import layoutPilliroo from '../../fixtures/layouts/pilliroo-11.json';
import layoutPillirooCorrected from '../../fixtures/layouts/pilliroo-11-corrected.json';
import mFlat from '../../fixtures/measurements/flat-15x10.json';
import mGableChimney from '../../fixtures/measurements/gable-chimney.json';
import mGable from '../../fixtures/measurements/gable-10x8-30.json';
import mHip from '../../fixtures/measurements/hip-12x8-25.json';
import mL from '../../fixtures/measurements/l-shape-valley.json';
import mPilliroo from '../../fixtures/measurements/pilliroo-11.json';
import mPillirooCorrected from '../../fixtures/measurements/pilliroo-11-corrected.json';
import productsJson from '../../fixtures/products.json';
import tokensJson from '../../fixtures/request-tokens.json';
import rFailed from '../../fixtures/requests/failed.json';
import rFlat from '../../fixtures/requests/measured-flat-15x10.json';
import rGableChimney from '../../fixtures/requests/measured-gable-chimney.json';
import rGable from '../../fixtures/requests/measured-gable-10x8-30.json';
import rHip from '../../fixtures/requests/measured-hip-12x8-25.json';
import rL from '../../fixtures/requests/measured-l-shape-valley.json';
import rPilliroo from '../../fixtures/requests/measured-pilliroo-11.json';
import rMeasuring from '../../fixtures/requests/measuring.json';
import rNeedsManual from '../../fixtures/requests/needs-manual-review.json';
import rQueued from '../../fixtures/requests/queued.json';
import staffJson from '../../fixtures/staff.json';

export const products = productsJson as Product[];
export const staff = staffJson as StaffUser[];
export const addresses = addressesJson as AddressSuggestion[];
export const buildings = buildingsJson as { addressId: string; candidates: BuildingCandidate[] }[];
export const addressRoofs = addressRoofsJson as Record<string, string>;
export const requestTokens = tokensJson as Record<string, string>;

export const measurements: Record<string, RoofMeasurement> = {
  'gable-10x8-30': mGable as RoofMeasurement,
  'hip-12x8-25': mHip as RoofMeasurement,
  'l-shape-valley': mL as RoofMeasurement,
  'flat-15x10': mFlat as RoofMeasurement,
  'gable-chimney': mGableChimney as RoofMeasurement,
  'pilliroo-11': mPilliroo as RoofMeasurement,
};

export const layouts: Record<string, PanelLayout> = {
  'gable-10x8-30': layoutGable as PanelLayout,
  'hip-12x8-25': layoutHip as PanelLayout,
  'l-shape-valley': layoutL as PanelLayout,
  'flat-15x10': layoutFlat as PanelLayout,
  'gable-chimney': layoutGableChimney as PanelLayout,
  'pilliroo-11': layoutPilliroo as PanelLayout,
};

/**
 * Exact answers for known corrections (CC-4): when the base measurement and the operations match, the mock
 * returns this roof-geometry result instead of its approximate engine (mocks/corrections.ts).
 */
export const exactCorrections: { measurement: RoofMeasurement; layout: PanelLayout }[] = [
  { measurement: mPillirooCorrected as RoofMeasurement, layout: layoutPillirooCorrected as PanelLayout },
];

/** Seeded requests in every state (newest first). */
export const seedRequests = [
  rQueued,
  rMeasuring,
  rPilliroo,
  rGable,
  rHip,
  rL,
  rFlat,
  rGableChimney,
  rNeedsManual,
  rFailed,
] as RoofRequestDetail[];

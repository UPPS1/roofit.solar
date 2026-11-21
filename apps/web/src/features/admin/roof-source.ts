// What the roof tabs (Kaart · 3D · Mõõdud · Paigutus) need, so the admin detail (FE-6, FE-7) and the
// customer's building step (CC-5) show the same views: a measurement, its layout and a way to recompute.
import type { LayoutParams, PanelLayout, RoofMeasurement } from '@roofit/contracts';

export type RoofSource = { measurement: RoofMeasurement; layout: PanelLayout | null };

/** "Arvuta uuesti": the admin saves the new layout (BE-6.3), the customer only previews it (CC-5). */
export type LayoutRecompute = {
  mutateAsync: (params: LayoutParams) => Promise<PanelLayout>;
  isPending: boolean;
};

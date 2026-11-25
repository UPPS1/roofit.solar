import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import facadeJson from '@roofit/contracts/fixtures/facades/loode-3-karksi.json';
import layoutJson from '@roofit/contracts/fixtures/layouts/loode-3-karksi.json';
import measurementJson from '@roofit/contracts/fixtures/measurements/loode-3-karksi.json';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ShowcaseHousePage } from '@/features/customer/components/ShowcaseHousePage';
import type { FacadeAppearance } from '@/features/customer/facade';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customer.showcase');
  return { title: `${t('title')} · House X`, robots: { index: false, follow: false } };
}

/** Loode tn 3, Karksi-Nuia: LOD2 roof (airborne laser scan) with the facade read from nine customer photos and oblique crops. */
export default function Page() {
  return (
    <ShowcaseHousePage
      address="Loode tn 3, Karksi-Nuia"
      measurement={measurementJson as RoofMeasurement}
      layout={layoutJson as PanelLayout}
      facade={facadeJson as FacadeAppearance}
      builderHref="/demo/loode-3-karksi/ehitaja"
    />
  );
}

import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import facadeJson from '@roofit/contracts/fixtures/facades/pilliroo-11-photos.json';
import layoutJson from '@roofit/contracts/fixtures/layouts/pilliroo-11.json';
import measurementJson from '@roofit/contracts/fixtures/measurements/pilliroo-11.json';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ShowcaseHousePage } from '@/features/customer/components/ShowcaseHousePage';
import type { FacadeAppearance } from '@/features/customer/facade';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customer.showcase');
  return { title: `${t('title')} · House X`, robots: { index: false, follow: false } };
}

/** Pilliroo tn 11: LOD2 roof with the facade read from seven customer photos. */
export default function Page() {
  return (
    <ShowcaseHousePage
      address="Pilliroo tn 11"
      measurement={measurementJson as RoofMeasurement}
      layout={layoutJson as PanelLayout}
      facade={facadeJson as FacadeAppearance}
    />
  );
}

import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import facadeJson from '@roofit/contracts/fixtures/facades/teksi-27.json';
import layoutJson from '@roofit/contracts/fixtures/layouts/teksi-27.json';
import measurementJson from '@roofit/contracts/fixtures/measurements/teksi-27.json';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ShowcaseHousePage } from '@/features/customer/components/ShowcaseHousePage';
import type { FacadeAppearance } from '@/features/customer/facade';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customer.showcase');
  return { title: `${t('title')} · House X`, robots: { index: false, follow: false } };
}

/** Teksi tn 27: walls from LOD2, roof rebuilt from them, openings and veranda from the customer photos. */
export default function Page() {
  return (
    <ShowcaseHousePage
      address="Teksi tn 27"
      measurement={measurementJson as RoofMeasurement}
      layout={layoutJson as PanelLayout}
      facade={facadeJson as FacadeAppearance}
    />
  );
}

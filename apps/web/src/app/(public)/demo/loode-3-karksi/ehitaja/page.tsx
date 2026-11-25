import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import facadeJson from '@roofit/contracts/fixtures/facades/loode-3-karksi.json';
import layoutJson from '@roofit/contracts/fixtures/layouts/loode-3-karksi.json';
import measurementJson from '@roofit/contracts/fixtures/measurements/loode-3-karksi.json';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PageContainer } from '@/components/layout/PageContainer';
import { BuilderView } from '@/features/builder/BuilderView';
import type { FacadeAppearance } from '@/features/customer/facade';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('builder.meta');
  return { title: `${t('title')} · House X`, robots: { index: false, follow: false } };
}

/** Loode tn 3, Karksi-Nuia: the builder view of the demo house (static fixtures, no API). */
export default function Page() {
  return (
    <PageContainer>
      <BuilderView
        address="Loode tn 3, Karksi-Nuia"
        measurement={measurementJson as RoofMeasurement}
        layout={layoutJson as PanelLayout}
        facade={facadeJson as FacadeAppearance}
      />
    </PageContainer>
  );
}

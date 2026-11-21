import { PageContainer } from '@/components/layout/PageContainer';
import type { PanelLayout, PublicRoofView, RoofMeasurement } from '@roofit/contracts';
import layoutJson from '@roofit/contracts/fixtures/layouts/pilliroo-11.json';
import measurementJson from '@roofit/contracts/fixtures/measurements/pilliroo-11.json';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RoofResult } from '@/features/customer/components/RoofResult';

const measurement = measurementJson as RoofMeasurement;
const layout = layoutJson as PanelLayout;

const view: PublicRoofView = {
  footprint: measurement.building.footprint,
  facets: measurement.facets,
  edges: measurement.edges,
  panels: layout.panels,
  perFacet: layout.perFacet,
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customer.meta');
  return { title: `${t('statusTitle')} · House X`, robots: { index: false, follow: false } };
}

/** Sample roof (Pilliroo tn 11 fixture) so the hosted app can show 3D without mock-mode MSW. */
export default async function DemoRoofPage() {
  const t = await getTranslations('customer.status');
  return (
    <PageContainer>
      <div className="flex flex-col gap-6 pt-10">
        <header className="flex flex-col gap-2">
          <p className="font-mono text-xs tracking-label text-ink-muted">{t('eyebrow')}</p>
          <h1 className="font-display text-5xl italic leading-none">{t('measuredTitle')}</h1>
          <p className="max-w-2xl text-ink-muted">{t('measuredLead')}</p>
        </header>
        <RoofResult view={view} />
      </div>
    </PageContainer>
  );
}

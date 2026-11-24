import { PageContainer } from '@/components/layout/PageContainer';
import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import facadeJson from '@roofit/contracts/fixtures/facades/teksi-27.json';
import layoutJson from '@roofit/contracts/fixtures/layouts/teksi-27.json';
import measurementJson from '@roofit/contracts/fixtures/measurements/teksi-27.json';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ShowcaseHouse3D } from '@/features/customer/components/ShowcaseHouse3D';
import type { FacadeAppearance } from '@/features/customer/facade';

const measurement = measurementJson as RoofMeasurement;
const layout = layoutJson as PanelLayout;
const facade = facadeJson as FacadeAppearance;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customer.showcase');
  return { title: `${t('title')} · House X`, robots: { index: false, follow: false } };
}

/** Teksi tn 27 in 3D: walls from LOD2, roof, openings and veranda from the customer photos (no API). */
export default async function ShowcaseHousePage() {
  const t = await getTranslations('customer.showcase');
  const openings = facade.walls.flatMap((w) => w.openings);
  const facts = [
    t('factRoof', {
      area: Math.round(measurement.totals.areaSlopedM2),
      pitch: Math.round(measurement.facets[0]?.pitchDeg ?? 0),
      ridge: measurement.building.ridgeHeightM?.toFixed(1) ?? '–',
    }),
    t('factWalls', {
      walls: facade.walls.length,
      windows: openings.filter((o) => o.kind === 'window').length,
      doors: openings.filter((o) => o.kind === 'door').length,
    }),
    t('factPorch'),
  ];
  return (
    <PageContainer>
      <div className="flex flex-col gap-6 pt-10">
        <header className="flex flex-col gap-2">
          <p className="font-mono text-xs tracking-label text-ink-muted">{t('eyebrow')}</p>
          <h1 className="font-display text-5xl italic leading-none">{t('title')}</h1>
          <p className="max-w-2xl text-ink-muted">{facade.summary}</p>
        </header>
        <ShowcaseHouse3D measurement={measurement} layout={layout} appearance={facade} />
        <ul className="flex flex-col gap-1 text-sm">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
        <p className="max-w-2xl text-sm text-ink-muted">{facade.note}</p>
      </div>
    </PageContainer>
  );
}

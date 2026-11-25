// A showcase house page: LOD2 (or rebuilt) roof and the facade read from the customer photos, in 3D
// from static fixtures (no API). Used by /demo/teksi-27 and /demo/pilliroo-11.
import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { PageContainer } from '@/components/layout/PageContainer';
import type { FacadeAppearance } from '../facade';
import { ShowcaseHouse3D } from './ShowcaseHouse3D';

export async function ShowcaseHousePage({
  address,
  measurement,
  layout,
  facade,
  builderHref,
}: {
  address: string;
  measurement: RoofMeasurement;
  layout: PanelLayout;
  facade: FacadeAppearance;
  /** The builder view of the same house (dimensions, point-to-point measuring). */
  builderHref?: string;
}) {
  const t = await getTranslations('customer.showcase');
  const openings = facade.walls.flatMap((w) => w.openings);
  const sloped = measurement.facets.filter((f) => f.orientation !== 'FLAT');
  const facts = [
    t('factRoof', {
      area: Math.round(measurement.totals.areaSlopedM2),
      pitch: Math.round(sloped[0]?.pitchDeg ?? measurement.facets[0]?.pitchDeg ?? 0),
      ridge: measurement.building.ridgeHeightM?.toFixed(1) ?? '–',
    }),
    t('factWalls', {
      walls: facade.walls.length,
      windows: openings.filter((o) => o.kind === 'window').length,
      doors: openings.filter((o) => o.kind === 'door').length,
    }),
    t('factPhotos', { count: facade.photoCount }),
  ];
  return (
    <PageContainer>
      <div className="flex flex-col gap-6 pt-10">
        <header className="flex flex-col gap-2">
          <p className="font-mono text-xs tracking-label text-ink-muted">{t('eyebrow', { address })}</p>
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
        {builderHref && (
          <Link href={builderHref} className="self-start text-sm underline underline-offset-4">
            {t('builderLink')}
          </Link>
        )}
      </div>
    </PageContainer>
  );
}

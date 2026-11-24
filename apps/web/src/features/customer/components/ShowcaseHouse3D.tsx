'use client';

// The showcase house in 3D from static data (no API): roof, walls, openings, veranda and entrance.
import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Spinner } from '@/components/ui';
import type { FacadeAppearance } from '../facade';

const Roof3D = dynamic(() => import('@/components/roof/Roof3D'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <Spinner />
    </div>
  ),
});

export function ShowcaseHouse3D({
  measurement,
  layout,
  appearance,
}: {
  measurement: RoofMeasurement;
  layout: PanelLayout;
  appearance: FacadeAppearance;
}) {
  const t = useTranslations('customer.showcase');
  const [panels, setPanels] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <div className="relative h-[62vh] min-h-[380px] overflow-hidden rounded-2xl border border-line bg-[#B8D1F2]">
      <Roof3D
        className="h-full w-full"
        measurement={measurement}
        layout={panels ? layout : null}
        selectedFacetId={selected}
        onSelectFacet={(id) => setSelected((cur) => (cur === id ? null : id))}
        layers={{ walls: true, panels, edges: false }}
        appearance={appearance}
      />
      <label className="absolute right-4 top-4 flex items-center gap-2 rounded-full border border-line bg-surface/90 px-3 py-1.5 text-sm backdrop-blur">
        <input type="checkbox" checked={panels} onChange={(e) => setPanels(e.target.checked)} />
        {t('panels', { count: layout.totals.panelCount })}
      </label>
    </div>
  );
}

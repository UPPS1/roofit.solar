'use client';

// CC-5: the selected building's roof on the building step, with the same tabs as the admin detail:
// Kaart · 3D · Mõõdud · Paigutus. "Arvuta uuesti" previews the layout; nothing is saved.
import type { PanelLayout } from '@roofit/contracts';
import type { FacadeAppearance } from '../facade';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { RoofExplorer } from '@/features/admin/components/RequestDetail';
import { useStartRefinement } from '@/features/admin/api/refinements';
import type { LayoutRecompute } from '@/features/admin/roof-source';
import { ApiError } from '@/lib/api';
import { useBuildingRoof, usePreviewLayout } from '../api/building-roof';

export function RoofPreview({
  buildingId,
  photoIds = [],
  appearance = null,
  startOn3d = false,
}: {
  buildingId: string;
  photoIds?: string[];
  /** Saved facade for this building, drawn on the 3D tab. */
  appearance?: FacadeAppearance | null;
  startOn3d?: boolean;
}) {
  const t = useTranslations('customer.building.roof');
  const tc = useTranslations('common');
  const roof = useBuildingRoof(buildingId);
  const preview = usePreviewLayout(buildingId);
  const [layout, setLayout] = useState<PanelLayout | null>(null);

  // CC-8: the AI review starts by itself once the roof is measured, so its result is ready in the
  // "AI" tab. The API reuses a running or recent review of the same building and limits the starts;
  // a refusal (AI off, daily limit) only means the tab shows no review.
  const startAi = useStartRefinement({ kind: 'building', id: buildingId }, photoIds);
  const aiStarted = useRef(false);
  useEffect(() => {
    if (!roof.isSuccess || aiStarted.current) return;
    aiStarted.current = true;
    startAi.mutate(undefined, { onError: () => undefined });
  }, [roof.isSuccess, startAi]);

  const recompute: LayoutRecompute = {
    isPending: preview.isPending,
    mutateAsync: async (params) => {
      const next = await preview.mutateAsync(params);
      setLayout(next);
      return next;
    },
  };

  let body;
  if (roof.isPending) {
    body = (
      <div className="flex justify-center py-16">
        <Spinner label={t('loading')} />
      </div>
    );
  } else if (roof.isError) {
    body =
      roof.error instanceof ApiError && roof.error.status === 404 ? (
        <EmptyState title={t('noDataTitle')} description={t('noData')} />
      ) : (
        <ErrorState
          title={t('error')}
          action={
            <Button size="sm" variant="secondary" onClick={() => void roof.refetch()}>
              {tc('actions.retry')}
            </Button>
          }
        />
      );
  } else {
    body = (
      <RoofExplorer
        source={{ measurement: roof.data.measurement, layout: layout ?? roof.data.layout }}
        recompute={recompute}
        aiTarget={{ kind: 'building', id: buildingId }}
        appearance={appearance}
        initialTab={startOn3d ? 'view3d' : 'map'}
      />
    );
  }

  return (
    <section className="flex flex-col gap-6 border-t border-line pt-10" data-testid="roof-preview">
      <div className="flex flex-col gap-2">
        <h2 className="font-display text-4xl italic">{t('title')}</h2>
        <p className="max-w-3xl text-ink-muted">{t('lead')}</p>
      </div>
      {body}
    </section>
  );
}

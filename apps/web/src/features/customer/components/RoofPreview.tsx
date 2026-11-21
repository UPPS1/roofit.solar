'use client';

// CC-5: loads the selected building's roof for the active tab. Recalculating previews a layout locally.
import type { PanelLayout } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { RoofTabContent, type RoofTab } from '@/features/admin/components/RequestDetail';
import type { LayoutRecompute } from '@/features/admin/roof-source';
import { ApiError } from '@/lib/api';
import { useBuildingRoof, usePreviewLayout } from '../api/building-roof';

export function RoofPreview({ buildingId, tab }: { buildingId: string; tab: RoofTab | null }) {
  const t = useTranslations('customer.building.roof');
  const tc = useTranslations('common');
  const roof = useBuildingRoof(buildingId, tab !== null);
  const preview = usePreviewLayout(buildingId);
  const [layout, setLayout] = useState<PanelLayout | null>(null);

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
      <RoofTabContent
        tab={tab}
        source={{ measurement: roof.data.measurement, layout: layout ?? roof.data.layout }}
        recompute={recompute}
      />
    );
  }

  return (
    <div hidden={tab === null} data-testid="roof-preview">
      {body}
    </div>
  );
}

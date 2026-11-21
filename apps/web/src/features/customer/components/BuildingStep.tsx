'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Spinner } from '@/components/ui/Spinner';
import { useRequireAddress } from '../use-require-address';
import { FlowSteps } from './FlowSteps';

// Step 2 shell. FE-2 adds the map and building choice in place of the placeholder below.
export function BuildingStep() {
  const t = useTranslations('customer.building');
  const tc = useTranslations('common.states');
  const { address, ready } = useRequireAddress();

  if (!ready || !address) {
    return (
      <div className="flex flex-1 items-center justify-center py-24">
        <Spinner label={tc('loading')} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8 pt-6 sm:pt-10">
      <FlowSteps current="building" />
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-5xl italic leading-none sm:text-6xl">{t('title')}</h1>
        <p className="text-lg text-ink-muted">{t('lead')}</p>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-y border-line py-4">
        <div className="flex flex-col gap-1">
          <span className="font-mono text-xs tracking-label text-ink-muted">{t('addressLabel')}</span>
          <span className="text-lg font-medium" data-testid="flow-address">
            {address.label}
          </span>
        </div>
        <Link href="/" className="text-sm underline underline-offset-4 hover:text-accent-strong">
          {t('changeAddress')}
        </Link>
      </div>
      <div className="flex aspect-[4/3] items-center justify-center rounded-panel border border-dashed border-line sm:aspect-[16/7]">
        <span className="font-mono text-xs tracking-label text-ink-muted">{t('mapComing')}</span>
      </div>
    </div>
  );
}

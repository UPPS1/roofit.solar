'use client';

// Step 3 shell. FE-3 adds the contact form in place of the placeholder below.
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Spinner } from '@/components/ui/Spinner';
import { useRequireAddress } from '../use-require-address';
import { BUILDING_PATH } from './AddressForm';
import { FlowSteps } from './FlowSteps';

export function ContactStep() {
  const t = useTranslations('customer.contact');
  const tc = useTranslations('common.states');
  const tb = useTranslations('customer.building');
  const router = useRouter();
  const { address, buildingId, ready } = useRequireAddress();

  // The building step must come first: undefined means it was skipped (e.g. typed URL).
  const buildingMissing = ready && buildingId === undefined;
  useEffect(() => {
    if (buildingMissing) router.replace(BUILDING_PATH);
  }, [buildingMissing, router]);

  if (!ready || !address || buildingId === undefined) {
    return (
      <div className="flex flex-1 items-center justify-center py-24">
        <Spinner label={tc('loading')} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8 pt-6 sm:pt-10">
      <FlowSteps current="contact" />
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-5xl italic leading-none sm:text-6xl">{t('title')}</h1>
        <p className="text-lg text-ink-muted">{t('lead')}</p>
      </div>

      <dl className="grid gap-4 border-y border-line py-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <dt className="font-mono text-xs tracking-label text-ink-muted">{tb('addressLabel')}</dt>
          <dd className="font-medium" data-testid="flow-address">
            {address.label}
          </dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="font-mono text-xs tracking-label text-ink-muted">{t('buildingLabel')}</dt>
          <dd className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="font-medium" data-testid="flow-building">
              {buildingId ? t('buildingChosen') : t('buildingManual')}
            </span>
            <Link
              href={BUILDING_PATH}
              className="text-sm underline underline-offset-4 hover:text-accent-strong"
            >
              {t('changeBuilding')}
            </Link>
          </dd>
        </div>
      </dl>

      {buildingId === null && (
        <div role="status" className="flex flex-col gap-1 border-l-2 border-info bg-info/5 px-5 py-4">
          <p className="font-medium text-info">{t('manualTitle')}</p>
          <p>{t('manualText')}</p>
        </div>
      )}

      <div className="flex aspect-[4/3] items-center justify-center rounded-panel border border-dashed border-line sm:aspect-[16/7]">
        <span className="font-mono text-xs tracking-label text-ink-muted">{t('formComing')}</span>
      </div>
    </div>
  );
}

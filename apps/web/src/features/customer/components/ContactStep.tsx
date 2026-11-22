'use client';

// Step 3 (FE-3): contact details and submit. After 202 the customer goes to the status page (FE-4).
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { statusPath } from '../api/roof-requests';
import type { SubmittedRequest } from '../flow-store';
import { useRequireAddress } from '../use-require-address';
import { ContactForm } from './ContactForm';
import { FLOW_PATHS, FlowSteps } from './FlowSteps';

export const CONTACT_PATH = '/paring/kontakt';

export function ContactStep() {
  const t = useTranslations('customer.contact');
  const tc = useTranslations('common.states');
  const tb = useTranslations('customer.building');
  const router = useRouter();
  const { address, buildingId, photos, submitted, setSubmitted, ready } = useRequireAddress();

  // The building step must come first: undefined means it was skipped (e.g. typed URL).
  const buildingMissing = ready && buildingId === undefined;
  useEffect(() => {
    if (buildingMissing) router.replace(FLOW_PATHS.address);
  }, [buildingMissing, router]);

  // Set on our own submit, so the form stays (busy) until the status page opens.
  const [leaving, setLeaving] = useState(false);

  function onSubmitted(request: SubmittedRequest) {
    setLeaving(true);
    setSubmitted(request);
    router.push(statusPath(request.id, request.publicToken));
  }

  if (!ready || !address || buildingId === undefined) {
    return (
      <div className="flex flex-1 items-center justify-center py-24">
        <Spinner label={tc('loading')} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8 pt-6 sm:pt-10">
      <FlowSteps current="model" />
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-4xl leading-tight sm:text-5xl">{t('title')}</h1>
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
              href={FLOW_PATHS.address}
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

      {submitted && !leaving ? (
        <div className="flex flex-col items-start gap-3 border-l-2 border-success bg-success/5 px-5 py-4">
          <p className="font-medium text-success">{t('alreadySentTitle')}</p>
          <p>{t('alreadySentText')}</p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => router.push(statusPath(submitted.id, submitted.publicToken))}
          >
            {t('openStatus')}
          </Button>
        </div>
      ) : (
        <div className="max-w-3xl">
          <ContactForm
            address={address}
            buildingId={buildingId}
            photoIds={photos && photos.buildingId === buildingId ? photos.ids : []}
            onSubmitted={onSubmitted}
          />
        </div>
      )}
    </div>
  );
}

'use client';

// Step 4 (FE-4): request status. Polls until the measurement is final, then shows the result:
// measured (summary cards) · needs_manual_review · failed · not found (wrong id/token).
import type { MeasurementStatus, PublicRoofRequest, RoofSummary } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { ErrorState } from '@/components/ui/States';
import { cn } from '@/lib/cn';
import { formatArea, formatCount, formatKwh, formatKwp } from '@/lib/format';
import { useRequestStatus, type RequestStatusOptions } from '../api/request-status';
import { fetchFacade, readFacadePhotos, type FacadeAppearance } from '../facade';
import { useFlow } from '../flow-store';
import { FlowSteps } from './FlowSteps';
import { PhotoGuide } from './PhotoGuide';
import { RoofResult } from './RoofResult';

const STEPS = ['findBuilding', 'measureRoof', 'placePanels'] as const;

function Title({ children }: { children: ReactNode }) {
  return <h1 className="font-display text-5xl italic leading-none sm:text-6xl">{children}</h1>;
}

/** queued → finding the building; measuring → measuring the roof (panels follow in the same job). */
function MeasuringProgress({ status }: { status: MeasurementStatus }) {
  const t = useTranslations('customer.status');
  const active = status === 'queued' ? 0 : 1;
  return (
    <ol className="flex flex-col gap-4" data-testid="status-progress">
      {STEPS.map((step, i) => {
        const state = i < active ? 'done' : i === active ? 'active' : 'pending';
        return (
          <li key={step} className="flex items-center gap-4">
            <span
              aria-hidden="true"
              className={cn(
                'relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2',
                state === 'done' && 'border-ink bg-ink text-paper',
                state === 'active' && 'border-accent',
                state === 'pending' && 'border-line',
              )}
            >
              {state === 'done' && (
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none">
                  <path
                    d="m3.5 8.5 3 3 6-7"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
              {state === 'active' && (
                <span className="h-2.5 w-2.5 rounded-full bg-accent motion-safe:animate-pulse" />
              )}
            </span>
            <span className={cn('text-lg', state === 'pending' ? 'text-ink-muted' : 'text-ink')}>
              {t(`steps.${step}`)}
              <span className="sr-only"> — {t(`stepState.${state}`)}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function SummaryCards({ summary }: { summary: RoofSummary }) {
  const t = useTranslations('customer.status');
  const cards: Array<{ key: string; label: string; value: string; strong?: boolean }> = [
    { key: 'roofArea', label: t('roofArea'), value: formatArea(summary.roofAreaSlopedM2) },
    { key: 'usableArea', label: t('usableArea'), value: formatArea(summary.usableAreaM2) },
    { key: 'panels', label: t('panels'), value: formatCount(summary.panelCount) },
    { key: 'power', label: t('power'), value: formatKwp(summary.kwp) },
    { key: 'production', label: t('production'), value: formatKwh(summary.annualKwh), strong: true },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5" data-testid="status-summary">
      {cards.map((c) => (
        <div
          key={c.key}
          className={cn(
            'flex flex-col gap-2 rounded-panel border p-4 sm:p-5',
            c.strong ? 'col-span-2 border-ink bg-accent/15 lg:col-span-1' : 'border-line bg-surface',
          )}
        >
          <dt className="font-mono text-xs tracking-label text-ink-muted">{c.label}</dt>
          <dd className="tabular font-display text-3xl leading-none sm:text-4xl">{c.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Notice({ tone, title, children }: { tone: 'info' | 'danger'; title: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        'flex flex-col gap-1 border-l-2 px-5 py-4',
        tone === 'info' ? 'border-info bg-info/5' : 'border-danger bg-danger/5',
      )}
    >
      <p className={cn('font-medium', tone === 'info' ? 'text-info' : 'text-danger')}>{title}</p>
      <p>{children}</p>
    </div>
  );
}

function StatusBody({
  data,
  token,
  timedOut,
  onCheckAgain,
  checking,
}: {
  data: PublicRoofRequest;
  token: string;
  timedOut: boolean;
  onCheckAgain: () => void;
  checking: boolean;
}) {
  const t = useTranslations('customer.status');
  const [facade, setFacade] = useState<FacadeAppearance | null>(null);
  const [facadeReading, setFacadeReading] = useState(false);
  const [facadeFailed, setFacadeFailed] = useState(false);
  const canDress = data.measurementStatus === 'measured' && Boolean(data.roofView);

  useEffect(() => {
    if (!canDress) return;
    let cancelled = false;
    void fetchFacade(data.id, token).then((saved) => {
      if (!cancelled && saved) setFacade(saved);
    });
    return () => {
      cancelled = true;
    };
  }, [canDress, data.id, token]);

  // AI-2: optional photos once the request is measured or goes to a person.
  // The same upload updates the 3D facade and roof from whatever the photos show.
  // FE-11.4: a measured request has the footprint, so the photo guide shows where to stand.
  const photos = (
    <PhotoGuide
      target={{ kind: 'request', requestId: data.id, token }}
      footprint={data.roofView?.footprint}
      photoCount={data.photoCount ?? 0}
      onUploaded={() => {
        if (!canDress) return;
        setFacadeReading(true);
        setFacadeFailed(false);
        void readFacadePhotos(data.id, token)
          .then(setFacade)
          .catch(() => setFacadeFailed(true))
          .finally(() => setFacadeReading(false));
      }}
    />
  );
  switch (data.measurementStatus) {
    case 'queued':
    case 'measuring':
      return (
        <>
          <div className="flex flex-col gap-3">
            <Title>{t('progressTitle')}</Title>
            <p className="max-w-2xl text-lg text-ink-muted">{t('progressLead')}</p>
          </div>
          <MeasuringProgress status={data.measurementStatus} />
          {timedOut && (
            <div className="flex flex-col items-start gap-3">
              <Notice tone="info" title={t('timedOutTitle')}>
                {t('timedOutText')}
              </Notice>
              <Button variant="secondary" size="sm" loading={checking} onClick={onCheckAgain}>
                {t('checkAgain')}
              </Button>
            </div>
          )}
        </>
      );
    case 'measured':
      return (
        <>
          <div className="flex flex-col gap-3">
            <Title>{t('measuredTitle')}</Title>
            <p className="max-w-2xl text-lg text-ink-muted">
              {data.summary ? t('measuredLead') : t('measuredNoSummary')}
            </p>
          </div>
          {data.summary && (
            <>
              <SummaryCards summary={data.summary} />
              <p className="text-sm text-ink-muted">{t('estimateNote')}</p>
            </>
          )}
          {data.roofView && (
            <RoofResult
              view={data.roofView}
              appearance={facade}
              readingPhotos={facadeReading}
              photoReadFailed={facadeFailed}
            />
          )}
          <p className="text-lg">{t('contactNext')}</p>
          {photos}
        </>
      );
    case 'needs_manual_review':
      return (
        <>
          <Title>{t('manualTitle')}</Title>
          <p className="max-w-2xl text-lg">{t('manualText')}</p>
          {photos}
        </>
      );
    case 'failed':
      return (
        <>
          <Title>{t('failedTitle')}</Title>
          <p className="max-w-2xl text-lg">{t('failedText')}</p>
        </>
      );
  }
}

export function StatusStep({
  requestId,
  token: urlToken,
  pollOptions,
}: {
  requestId: string;
  token: string | null;
  /** Tests shorten the polling interval and window. */
  pollOptions?: RequestStatusOptions;
}) {
  const t = useTranslations('customer.status');
  const tc = useTranslations('common');
  const flow = useFlow();
  // The link normally carries the token; right after submitting it is also in the flow state.
  const flowToken = flow.submitted?.id === requestId ? flow.submitted.publicToken : null;
  const token = urlToken ?? flowToken;
  const waitingForFlow = !urlToken && !flow.hydrated;
  const status = useRequestStatus(requestId, waitingForFlow ? null : token, pollOptions);

  let body: ReactNode;
  if (waitingForFlow || (status.isPending && !status.notFound)) {
    body = (
      <div className="flex justify-center py-16">
        <Spinner label={tc('states.loading')} />
      </div>
    );
  } else if (status.notFound) {
    body = (
      <>
        <Title>{t('notFoundTitle')}</Title>
        <p className="max-w-2xl text-lg text-ink-muted">{t('notFoundText')}</p>
        <Link href="/" className="self-start text-lg underline underline-offset-4 hover:text-accent-strong">
          {t('startOver')}
        </Link>
      </>
    );
  } else if (status.isError || !status.data) {
    body = (
      <ErrorState
        title={t('errorTitle')}
        description={tc('states.networkError')}
        action={
          <Button size="sm" variant="secondary" onClick={() => void status.refetch()}>
            {tc('actions.retry')}
          </Button>
        }
      />
    );
  } else {
    body = (
      <StatusBody
        data={status.data}
        token={token!}
        timedOut={status.timedOut}
        checking={status.isFetching}
        onCheckAgain={() => void status.refetch()}
      />
    );
  }

  const data = status.data;
  return (
    <div className="flex flex-col gap-8 pt-6 sm:pt-10">
      <FlowSteps current="model" linkBack={false} />
      {!status.notFound && (
        <p className="-mb-4 font-mono text-xs tracking-label text-accent-strong">{t('eyebrow')}</p>
      )}
      {/* Status changes are announced to screen readers. */}
      <section aria-live="polite" aria-busy={status.isFetching} className="flex flex-col gap-6">
        {body}
      </section>
      {data && (
        <dl className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <dt className="font-mono text-xs tracking-label text-ink-muted">{t('addressLabel')}</dt>
            <dd className="font-medium">{data.addressLabel}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="font-mono text-xs tracking-label text-ink-muted">{t('requestLabel')}</dt>
            <dd className="font-mono text-sm" data-testid="request-id">
              {data.id}
            </dd>
          </div>
        </dl>
      )}
    </div>
  );
}

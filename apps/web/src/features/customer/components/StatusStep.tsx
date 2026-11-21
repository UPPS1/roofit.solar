'use client';

// Step 4 shell. FE-4 adds the status polling (GET /v1/roof-requests/{id}?token=) and the result views.
import { useTranslations } from 'next-intl';
import { FlowSteps } from './FlowSteps';

export function StatusStep({ requestId }: { requestId: string; token: string | null }) {
  const t = useTranslations('customer.status');
  return (
    <div className="flex flex-col gap-8 pt-6 sm:pt-10">
      <FlowSteps current="result" />
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-5xl italic leading-none sm:text-6xl">{t('title')}</h1>
        <p className="text-lg text-ink-muted">{t('lead')}</p>
      </div>
      <div className="flex flex-col gap-1 border-y border-line py-4">
        <span className="font-mono text-xs tracking-label text-ink-muted">{t('requestLabel')}</span>
        <span className="font-mono text-sm" data-testid="request-id">
          {requestId}
        </span>
      </div>
      <div className="flex aspect-[4/3] items-center justify-center rounded-panel border border-dashed border-line sm:aspect-[16/7]">
        <span className="font-mono text-xs tracking-label text-ink-muted">{t('comingSoon')}</span>
      </div>
    </div>
  );
}

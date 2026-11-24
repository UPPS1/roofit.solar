'use client';

// The whole photo guide as numbered steps, to read through or send to whoever takes the photos.
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import type { CaptureSpot } from '../capture/spots';
import { compassOf } from '../capture/walls';

const PREP = ['light', 'level', 'order', 'frame', 'blocked', 'privacy', 'names'] as const;

export function GuideSteps({
  spots,
  spotTitle,
}: {
  spots: readonly CaptureSpot[];
  spotTitle: (spot: CaptureSpot) => string;
}) {
  const t = useTranslations('customer.photoGuide');
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);

  const step = (s: CaptureSpot) =>
    [
      t('steps.aim', { toward: t(`toward.${compassOf(s.headingDeg)}`) }),
      t(`howTo.${s.kind}`, { distance: Math.round(s.distanceM) }),
    ].join(' ');
  const prep = PREP.map((key) => t(`steps.prep.${key}`));

  const text = [
    t('steps.textTitle'),
    '',
    t('steps.prepTitle'),
    ...prep.map((line) => `• ${line}`),
    '',
    t('steps.spotsTitle', { count: spots.length }),
    ...spots.map((s) => `${spotTitle(s)}\n   ${step(s)}`),
  ].join('\n');

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied('ok');
    } catch {
      setCopied('failed');
    }
  }

  return (
    <details className="rounded-panel border border-line bg-paper p-4" data-testid="guide-steps">
      <summary className="cursor-pointer font-semibold">{t('steps.title', { count: spots.length })}</summary>
      <div className="mt-3 flex flex-col gap-4 text-sm">
        <p className="text-ink-muted">{t('steps.lead')}</p>
        <div className="flex flex-col gap-1">
          <h4 className="font-semibold">{t('steps.prepTitle')}</h4>
          <ul className="list-disc pl-5">
            {prep.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-1">
          <h4 className="font-semibold">{t('steps.spotsTitle', { count: spots.length })}</h4>
          <ol className="flex flex-col gap-2">
            {spots.map((s) => (
              <li key={s.id}>
                <span className="font-semibold">{spotTitle(s)}</span>
                <br />
                <span className="text-ink-muted">{step(s)}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="secondary" onClick={() => void copy()}>
            {t('steps.copy')}
          </Button>
          {copied && (
            <span role="status" className="text-ink-muted">
              {copied === 'ok' ? t('steps.copied') : t('steps.copyFailed')}
            </span>
          )}
        </div>
      </div>
    </details>
  );
}

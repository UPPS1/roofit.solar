'use client';

import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

/** A presentation model only; measured customer roofs keep their original geometry. */
export function HeroHouse({ className }: { className?: string }) {
  const t = useTranslations('customer.home');
  const host = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | undefined;
    const element = host.current;
    if (!element) return;
    void import('./hero-house-scene')
      .then(({ mountHeroHouse }) => {
        if (cancelled) return;
        dispose = mountHeroHouse(element, {
          onReady: () => setReady(true),
          onUnavailable: () => setReady(false),
        });
      })
      .catch(() => {
        if (!cancelled) setReady(false);
      });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, []);

  return (
    <div className={cn('relative w-full', className)}>
      <div
        ref={host}
        role="group"
        tabIndex={ready ? 0 : undefined}
        aria-label={t('heroLabel')}
        aria-describedby={ready ? hintId : undefined}
        className="relative aspect-[6/5] w-full rounded-[2rem] outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-4 [&_canvas]:relative [&_canvas]:z-10 [&_canvas]:h-full [&_canvas]:w-full [&_canvas]:cursor-grab [&_canvas]:active:cursor-grabbing"
        data-ready={ready}
      >
        <Image
          src="/images/hero-house.png"
          alt={t('heroLabel')}
          fill
          priority
          sizes="(min-width: 1024px) 560px, 100vw"
          className={cn('object-contain transition-opacity duration-700', ready && 'opacity-0')}
        />
      </div>
      <p
        id={hintId}
        aria-hidden={!ready}
        className={cn(
          'pointer-events-none absolute inset-x-0 bottom-1 flex items-center justify-center gap-2 text-[11px] tracking-wide text-ink-muted transition-opacity',
          !ready && 'invisible opacity-0',
        )}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="m5 8-3 3 3 3m14-6 3 3-3 3M3 11h18M8 17c2 2 6 2 8 0"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {t('heroHint')}
      </p>
    </div>
  );
}

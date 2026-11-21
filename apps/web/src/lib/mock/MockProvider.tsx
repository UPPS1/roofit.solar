'use client';

import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect, useState, type ReactNode } from 'react';
import { Spinner } from '@/components/ui/Spinner';
import { MOCK_ENABLED } from './config';

const MockToolbar = dynamic(() => import('./MockToolbar').then((m) => m.MockToolbar), { ssr: false });

/**
 * In mock mode the app renders only after the MSW worker is running, so no request can slip past it.
 * Outside mock mode this is a pass-through.
 */
export function MockProvider({ children }: { children: ReactNode }) {
  const t = useTranslations('common.mock');
  const [ready, setReady] = useState(!MOCK_ENABLED);

  useEffect(() => {
    if (!MOCK_ENABLED) return;
    let cancelled = false;
    import('./browser')
      .then((m) => m.startMocking())
      .then(() => !cancelled && setReady(true))
      .catch((err) => {
        console.error('[mock] MSW failed to start', err);
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label={t('starting')} />
      </div>
    );
  }
  return (
    <>
      {children}
      {MOCK_ENABLED && <MockToolbar />}
    </>
  );
}

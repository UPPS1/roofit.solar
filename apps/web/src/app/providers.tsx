'use client';

import { useLocale } from 'next-intl';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/Toast';
import { numberLocale, resolveLocale } from '@/i18n/messages';
import { setNumberLocale } from '@/lib/format';
import { MockProvider } from '@/lib/mock/MockProvider';
import { QueryProvider } from '@/lib/query';

/** Client-side providers. Order matters: mocks start before anything can query. */
export function Providers({ children }: { children: ReactNode }) {
  // numbers follow the page language (format.ts is shared by client components)
  setNumberLocale(numberLocale(resolveLocale(useLocale())));
  return (
    <QueryProvider>
      <ToastProvider>
        <MockProvider>{children}</MockProvider>
      </ToastProvider>
    </QueryProvider>
  );
}

'use client';

import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/Toast';
import { MockProvider } from '@/lib/mock/MockProvider';
import { QueryProvider } from '@/lib/query';

/** Client-side providers. Order matters: mocks start before anything can query. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryProvider>
      <ToastProvider>
        <MockProvider>{children}</MockProvider>
      </ToastProvider>
    </QueryProvider>
  );
}

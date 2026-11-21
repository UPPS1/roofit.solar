import type { ReactNode } from 'react';
import { SiteHeader } from '@/features/customer/components/SiteHeader';

/** Customer pages: brand header, content, nothing else to distract from the flow. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pb-20 sm:px-8">{children}</main>
    </div>
  );
}

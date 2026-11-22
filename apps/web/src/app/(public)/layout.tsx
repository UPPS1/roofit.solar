import type { ReactNode } from 'react';
import { SiteFooter } from '@/features/customer/components/SiteFooter';
import { SiteHeader } from '@/features/customer/components/SiteHeader';

/** Customer pages: House X navigation, content, footer. Each page sets its own width. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex w-full flex-1 flex-col">{children}</main>
      <SiteFooter />
    </div>
  );
}

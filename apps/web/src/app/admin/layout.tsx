import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { MockSession } from '@/features/admin/MockSession';
import { ViewSwitcher } from '@/features/demo/ViewSwitcher';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('title'), robots: { index: false, follow: false } };
}

/** Roofit staff area: wide layout for maps and tables. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations('admin.shell');
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-[90rem] items-center justify-between px-4 py-5 sm:px-8">
        <Link href="/" className="text-2xl font-semibold tracking-tight">
          roofit<span className="text-accent">.</span>solar
        </Link>
        <ViewSwitcher
          current="admin"
          fallback={<span className="font-mono text-xs tracking-label text-ink-muted">{t('label')}</span>}
        />
      </header>
      <main className="mx-auto flex w-full max-w-[90rem] flex-1 flex-col px-4 pb-20 sm:px-8">
        <MockSession>{children}</MockSession>
      </main>
    </div>
  );
}

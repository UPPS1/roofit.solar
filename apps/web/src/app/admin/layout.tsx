import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Logo } from '@/components/brand/Logo';
import { LanguageSwitch } from '@/components/layout/LanguageSwitch';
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
      <header className="bg-graphite text-white">
        <div className="mx-auto flex w-full max-w-[90rem] items-center justify-between px-4 py-4 sm:px-8">
          <Link href="/" className="text-white">
            <Logo />
          </Link>
          <div className="flex items-center gap-3">
            <LanguageSwitch />
            <ViewSwitcher
              current="admin"
              onDark
              fallback={
                <span className="rounded-full border border-white/30 px-3.5 py-1.5 text-xs font-semibold text-white/85">
                  {t('label')}
                </span>
              }
            />
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[90rem] flex-1 flex-col px-4 pb-20 pt-6 sm:px-8">
        <MockSession>{children}</MockSession>
      </main>
    </div>
  );
}

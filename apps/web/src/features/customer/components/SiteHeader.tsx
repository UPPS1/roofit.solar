import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ViewSwitcher } from '@/features/demo/ViewSwitcher';

export async function SiteHeader() {
  const t = await getTranslations('common');
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-8">
      <Link href="/" className="text-2xl font-semibold tracking-tight" aria-label={t('brand')}>
        roofit<span className="text-accent">.</span>solar
      </Link>
      <ViewSwitcher
        current="customer"
        fallback={
          <span className="font-mono text-sm" aria-hidden="true">
            ET
          </span>
        }
      />
    </header>
  );
}

import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Logo } from '@/components/brand/Logo';

export async function SiteFooter() {
  const t = await getTranslations('customer.nav');
  return (
    <footer className="border-t border-line bg-paper">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 sm:px-8">
        <Link href="/" className="text-ink">
          <Logo className="text-2xl" />
        </Link>
        <div className="flex flex-wrap items-center gap-6 text-sm font-semibold">
          <Link href="/#kuidas" className="hover:text-accent-strong">
            {t('how')}
          </Link>
          <Link href="/#meist" className="hover:text-accent-strong">
            {t('about')}
          </Link>
          <span className="font-normal text-ink-muted">{t('copyright')}</span>
        </div>
      </div>
    </footer>
  );
}

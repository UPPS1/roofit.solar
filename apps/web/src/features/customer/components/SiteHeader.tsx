import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Logo } from '@/components/brand/Logo';
import { LanguageSwitch } from '@/components/layout/LanguageSwitch';
import { ViewSwitcher } from '@/features/demo/ViewSwitcher';

export const MEASURE_PATH = '/paring';

/**
 * House X navigation: dark green bar, word mark, section links, language and the green "start" pill.
 * On phones the pill is hidden (the page's own buttons lead into the flow) so the bar fits 360 px.
 */
export async function SiteHeader() {
  const t = await getTranslations('common');
  const tn = await getTranslations('customer.nav');
  return (
    <header className="bg-graphite text-white">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-8">
        <Link href="/" aria-label={t('brand')} className="text-white">
          <Logo />
        </Link>
        <nav className="flex items-center gap-2 sm:gap-6">
          <Link
            href="/#kuidas"
            className="hidden text-sm font-semibold text-white/90 hover:text-white sm:inline"
          >
            {tn('how')}
          </Link>
          <Link
            href="/#meist"
            className="hidden text-sm font-semibold text-white/90 hover:text-white sm:inline"
          >
            {tn('about')}
          </Link>
          <LanguageSwitch />
          <Link
            href={MEASURE_PATH}
            className="hidden rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-strong sm:inline-flex sm:px-5 sm:py-2.5"
          >
            {tn('start')}
          </Link>
          <ViewSwitcher current="customer" fallback={null} onDark />
        </nav>
      </div>
    </header>
  );
}

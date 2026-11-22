'use client';

// ET | EN switch in the dark navigation bar. The choice goes into a cookie (read by i18n/request.ts) and
// the page re-renders on the server in the new language; nothing else on the page is reset.
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { LOCALE_COOKIE, LOCALES, resolveLocale, type Locale } from '@/i18n/messages';
import { cn } from '@/lib/cn';

const ONE_YEAR = 60 * 60 * 24 * 365;

export function LanguageSwitch({ className }: { className?: string }) {
  const t = useTranslations('common.language');
  const current = resolveLocale(useLocale());
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function choose(next: Locale) {
    if (next === current) return;
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
    startTransition(() => router.refresh());
  }

  return (
    <div
      role="group"
      aria-label={t('label')}
      aria-busy={pending || undefined}
      className={cn('inline-flex gap-0.5 rounded-full border border-white/25 p-[3px]', className)}
    >
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={l === current}
          title={t(l)}
          onClick={() => choose(l)}
          className={cn(
            'min-h-[30px] min-w-[38px] rounded-full text-xs font-bold uppercase tracking-[0.06em] transition-colors',
            l === current ? 'bg-white text-graphite' : 'text-white/90 hover:text-white',
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

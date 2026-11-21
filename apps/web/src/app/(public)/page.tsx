import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AddressForm } from '@/features/customer/components/AddressForm';
import { RoofIllustration } from '@/features/customer/components/RoofIllustration';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customer.meta');
  return { title: `${t('title')} · roofit.solar` };
}

const STEPS = ['address', 'building', 'result'] as const;

// Landing page (FE-1.1): value proposition, address search, how it works.
export default async function HomePage() {
  const t = await getTranslations('customer.home');
  return (
    <div className="flex flex-col gap-16 pt-6 sm:gap-24 sm:pt-12">
      <section className="grid items-center gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16">
        <div className="flex flex-col gap-6">
          <p className="font-mono text-xs tracking-label text-accent-strong">{t('eyebrow')}</p>
          <h1 className="font-display text-5xl italic leading-[0.95] sm:text-7xl">{t('title')}</h1>
          <p className="max-w-xl text-lg text-ink-muted">{t('lead')}</p>
          <div className="max-w-xl pt-2">
            <AddressForm />
          </div>
          <p className="max-w-xl text-sm text-ink-muted">{t('source')}</p>
        </div>
        <RoofIllustration className="mx-auto hidden w-full max-w-md sm:block" />
      </section>

      <section aria-labelledby="how-it-works" className="flex flex-col gap-6 border-t border-ink/70 pt-6">
        <h2 id="how-it-works" className="font-mono text-xs tracking-label text-ink-muted">
          {t('stepsTitle')}
        </h2>
        <ol className="grid gap-8 sm:grid-cols-3 sm:gap-10">
          {STEPS.map((step, i) => (
            <li key={step} className="flex flex-col gap-2">
              <span className="font-mono text-sm text-accent-strong">{String(i + 1).padStart(2, '0')}</span>
              <h3 className="font-display text-3xl italic">{t(`steps.${step}.title`)}</h3>
              <p className="text-ink-muted">{t(`steps.${step}.text`)}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

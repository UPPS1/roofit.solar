import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { AddressForm } from '@/features/customer/components/AddressForm';
import { HeroHouse } from '@/features/customer/components/HeroHouse';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customer.meta');
  return { title: `${t('title')} · House X` };
}

const STEPS = ['address', 'photos', 'roof3d', 'quote'] as const;
const WRAP = 'mx-auto w-full max-w-6xl px-4 sm:px-8';
const EYEBROW = 'text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted';
const PILL =
  'inline-flex h-[52px] items-center justify-center rounded-full px-8 text-base font-semibold transition-colors';

// Landing page (FE-1.1, House X design): hero with the 3D house, how it works, about, address search.
export default async function HomePage() {
  const t = await getTranslations('customer.home');
  const [title1, title2] = t('title').split('. ');
  return (
    <div className="flex flex-col">
      {/* Hero: green, pale yellow, then the page colour */}
      <section className="bg-[linear-gradient(180deg,rgb(122_166_98)_0%,rgb(246_246_190)_55%,rgb(var(--paper))_100%)]">
        <div className={`${WRAP} grid items-center gap-10 pb-16 pt-14 lg:grid-cols-2 lg:pb-24 lg:pt-24`}>
          <div className="flex flex-col gap-7">
            <h1 className="font-display text-6xl font-extrabold leading-[0.95] sm:text-7xl lg:text-[5.5rem]">
              {title1}.
              <br />
              {title2}
            </h1>
            <p className="max-w-xl text-lg leading-relaxed text-ink/80">{t('lead')}</p>
            <div className="flex flex-wrap gap-3">
              <Link href="#aadress" className={`${PILL} bg-accent text-white hover:bg-accent-strong`}>
                {t('ctaMeasure')}
              </Link>
              <Link href="#kuidas" className={`${PILL} border border-ink/15 text-ink hover:bg-white/60`}>
                {t('ctaHow')}
              </Link>
            </div>
          </div>
          <figure className="flex flex-col items-center gap-2">
            <HeroHouse className="max-w-xl" />
            <figcaption className="text-center text-xs text-ink-muted">{t('heroCaption')}</figcaption>
          </figure>
        </div>
      </section>

      {/* How it works */}
      <section id="kuidas" aria-labelledby="kuidas-title" className="scroll-mt-6 py-20 sm:py-24">
        <div className={`${WRAP} flex flex-col gap-12`}>
          <div className="flex flex-col gap-4">
            <p className={EYEBROW}>{t('stepsEyebrow')}</p>
            <h2 id="kuidas-title" className="max-w-md font-display text-4xl leading-tight sm:text-5xl">
              {t('stepsTitle')}
            </h2>
          </div>
          <ol className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
            {STEPS.map((step, i) => (
              <li key={step} className="flex flex-col gap-3 border-t border-line pt-6">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-sm font-bold text-white">
                  {i + 1}
                </span>
                <h3 className="font-display text-xl">{t(`steps.${step}.title`)}</h3>
                <p className="text-ink-muted">{t(`steps.${step}.text`)}</p>
              </li>
            ))}
          </ol>
          <Link href="#aadress" className={`${PILL} self-start bg-accent text-white hover:bg-accent-strong`}>
            {t('ctaMeasure')}
          </Link>
        </div>
      </section>

      {/* About */}
      <section id="meist" aria-labelledby="meist-title" className="scroll-mt-6 bg-soft py-20 sm:py-24">
        <div className={`${WRAP} grid gap-10 lg:grid-cols-2`}>
          <div className="flex flex-col gap-4">
            <p className={EYEBROW}>{t('aboutEyebrow')}</p>
            <h2 id="meist-title" className="max-w-md font-display text-4xl leading-tight sm:text-5xl">
              {t('aboutTitle')}
            </h2>
          </div>
          <div className="flex flex-col gap-5 text-lg leading-relaxed text-ink-muted">
            <p>{t('about1')}</p>
            <p>{t('about2')}</p>
          </div>
        </div>
      </section>

      {/* Address */}
      <section id="aadress" aria-labelledby="aadress-title" className="scroll-mt-6 py-20 sm:py-24">
        <div className={`${WRAP} flex flex-col gap-6`}>
          <div className="flex flex-col gap-4">
            <p className={EYEBROW}>{t('addressEyebrow')}</p>
            <h2 id="aadress-title" className="font-display text-4xl leading-tight sm:text-5xl">
              {t('addressTitle')}
            </h2>
            <p className="max-w-xl text-lg text-ink-muted">{t('addressLead')}</p>
          </div>
          <div className="max-w-2xl rounded-panel border border-line bg-surface p-6 shadow-[0_1px_2px_rgb(30_50_20/0.05),0_18px_40px_-24px_rgb(30_50_20/0.25)] sm:p-8">
            <AddressForm />
          </div>
        </div>
      </section>
    </div>
  );
}

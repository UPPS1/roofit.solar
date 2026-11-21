import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';

export const FLOW_STEPS = ['address', 'building', 'contact', 'result'] as const;
export type FlowStep = (typeof FLOW_STEPS)[number];

/** "Aadress · Hoone · Kontakt · Tulemus" progress line for the customer flow pages. */
export function FlowSteps({ current, className }: { current: FlowStep; className?: string }) {
  const t = useTranslations('customer.flow');
  const index = FLOW_STEPS.indexOf(current);
  return (
    <nav aria-label={t('label')} className={className}>
      <p className="mb-2 font-mono text-xs tracking-label text-ink-muted sm:hidden">
        {t('step', { current: index + 1, total: FLOW_STEPS.length })} · {t(`steps.${current}`)}
      </p>
      <ol className="flex gap-1.5 sm:gap-6">
        {FLOW_STEPS.map((step, i) => (
          <li
            key={step}
            aria-current={i === index ? 'step' : undefined}
            className={cn(
              'flex flex-1 flex-col gap-2 font-mono text-xs tracking-label sm:flex-none',
              i <= index ? 'text-ink' : 'text-ink-muted',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'h-0.5 w-full sm:w-28',
                i < index ? 'bg-ink' : i === index ? 'bg-accent' : 'bg-line',
              )}
            />
            <span className="hidden sm:inline">
              {String(i + 1).padStart(2, '0')} {t(`steps.${step}`)}
            </span>
            <span className="sr-only sm:hidden">{t(`steps.${step}`)}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

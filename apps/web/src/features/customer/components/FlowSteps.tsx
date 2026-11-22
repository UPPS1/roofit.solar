import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { cn } from '@/lib/cn';

export const FLOW_STEPS = ['address', 'photos', 'model'] as const;
export type FlowStep = (typeof FLOW_STEPS)[number];

/** Where each step lives; finished steps link back there (the flow state keeps what was entered). */
export const FLOW_PATHS: Record<FlowStep, string> = {
  address: '/paring',
  photos: '/paring/fotod',
  model: '/paring/mudel',
};

/** "Aadress → Fotod → 3D-mudel" progress line for the customer flow pages. */
export function FlowSteps({
  current,
  linkBack = true,
  className,
}: {
  current: FlowStep;
  /** Off on the status page: the request is sent, going back would start a new one. */
  linkBack?: boolean;
  className?: string;
}) {
  const t = useTranslations('customer.flow');
  const index = FLOW_STEPS.indexOf(current);
  return (
    <nav aria-label={t('label')} className={className}>
      <ol className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        {FLOW_STEPS.map((step, i) => {
          const done = i < index;
          const dot = (
            <span
              aria-hidden="true"
              className={cn(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-xs',
                done && 'border-accent bg-accent text-white',
                i === index && 'border-accent text-accent-strong',
                i > index && 'border-line',
              )}
            >
              {done ? '✓' : i + 1}
            </span>
          );
          const text = t(`steps.${step}`);
          return (
            <li
              key={step}
              aria-current={i === index ? 'step' : undefined}
              className={cn(
                'flex items-center gap-2',
                i <= index ? 'text-ink' : 'text-ink-muted',
                i < FLOW_STEPS.length - 1 && 'after:h-0.5 after:w-6 after:rounded after:bg-line',
              )}
            >
              {done && linkBack ? (
                <Link
                  href={FLOW_PATHS[step]}
                  className="flex items-center gap-2 py-1.5 hover:text-accent-strong"
                >
                  {dot}
                  {text}
                </Link>
              ) : (
                <span className="flex items-center gap-2 py-1.5">
                  {dot}
                  {text}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

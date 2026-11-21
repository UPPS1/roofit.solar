import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Panel with a hairline border and soft radius (Talsinki filter panel). */
export function Card({
  title,
  actions,
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLElement> & { title?: ReactNode; actions?: ReactNode }) {
  return (
    <section className={cn('rounded-panel border border-ink/80 bg-surface p-5', className)} {...rest}>
      {(title || actions) && (
        <header className="mb-4 flex items-center justify-between gap-4">
          {title && <h3 className="font-mono text-xs tracking-label text-ink-muted">{title}</h3>}
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

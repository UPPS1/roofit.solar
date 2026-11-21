import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** "Nothing here yet" state for lists and panels. */
export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3 border border-dashed border-line px-6 py-10 text-center',
        className,
      )}
    >
      <p className="font-display text-2xl italic">{title}</p>
      {description && <p className="max-w-md text-ink-muted">{description}</p>}
      {action}
    </div>
  );
}

/** Error state with an optional retry action. */
export function ErrorState({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-start gap-3 border-l-2 border-danger bg-danger/5 px-5 py-4',
        className,
      )}
    >
      <p className="font-medium text-danger">{title}</p>
      {description && <p className="text-ink">{description}</p>}
      {action}
    </div>
  );
}

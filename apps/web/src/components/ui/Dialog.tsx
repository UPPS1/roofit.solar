'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Modal dialog on the native <dialog> element: focus is trapped and Esc closes it (browser behaviour),
 * focus returns to the opener on close.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  footer,
  children,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose(); // click on the backdrop
      }}
      className={cn(
        'w-[min(32rem,calc(100vw-2rem))] rounded-panel border border-ink bg-surface p-0 text-ink backdrop:bg-ink/40',
        className,
      )}
    >
      <div className="flex flex-col gap-4 p-6">
        <h2 id={titleId} className="font-display text-3xl italic leading-tight">
          {title}
        </h2>
        {description && (
          <p id={descId} className="text-ink-muted">
            {description}
          </p>
        )}
        {children}
        {footer && <div className="mt-2 flex justify-end gap-3">{footer}</div>}
      </div>
    </dialog>
  );
}

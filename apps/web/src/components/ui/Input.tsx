'use client';

import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { describedBy, Field } from './Field';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** Unit shown inside the field on the right, e.g. "m". */
  unit?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, unit, className, id: idProp, ...rest },
  ref,
) {
  const autoId = useId();
  const id = idProp ?? autoId;
  return (
    <Field id={id} label={label} hint={hint} error={error} className={className}>
      <div className="relative">
        <input
          ref={ref}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, hint)}
          className={cn(
            'h-11 w-full rounded-xl border bg-surface px-3.5 text-[15px] placeholder:text-ink-muted/70',
            'focus:border-ink focus:outline-none focus-visible:outline-accent',
            error ? 'border-danger' : 'border-line',
            unit && 'pr-10',
          )}
          {...rest}
        />
        {unit && (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-sm text-ink-muted">
            {unit}
          </span>
        )}
      </div>
    </Field>
  );
});

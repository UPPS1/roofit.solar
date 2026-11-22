'use client';

// Multi-line field in the same style as ui/Input. Lives here until another feature needs it (frontend.md).
import { forwardRef, useId, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { describedBy, Field } from '@/components/ui/Field';
import { cn } from '@/lib/cn';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hint, error, className, id: idProp, rows = 4, ...rest },
  ref,
) {
  const autoId = useId();
  const id = idProp ?? autoId;
  return (
    <Field id={id} label={label} hint={hint} error={error} className={className}>
      <textarea
        ref={ref}
        id={id}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={cn(
          'w-full resize-y rounded-xl border bg-surface px-3.5 py-2.5 text-[15px] placeholder:text-ink-muted/70',
          'focus:border-ink focus:outline-none focus-visible:outline-accent',
          error ? 'border-danger' : 'border-line',
        )}
        {...rest}
      />
    </Field>
  );
});

'use client';

// Small building blocks of the planner's side panel.
import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { parsePrice } from './calc';

/** Collapsible side panel section; every section uses the same heading and spacing. */
export function SideSection({
  title,
  id,
  open,
  defaultOpen = false,
  onOpenChange,
  aside,
  children,
}: {
  title: ReactNode;
  id?: string;
  /** Controlled: the Measure section turns measuring on and off with its open state. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Next to the heading, e.g. a "Demo" tag. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details
      id={id}
      open={open ?? defaultOpen}
      onToggle={(e) => onOpenChange?.((e.currentTarget as HTMLDetailsElement).open)}
      className="group scroll-mt-24 border-b border-line"
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-6 py-5 [&::-webkit-details-marker]:hidden">
        <h2 className="min-w-0 flex-1 font-display text-lg">{title}</h2>
        {aside}
        <span
          aria-hidden="true"
          className="h-2 w-2 -translate-y-0.5 rotate-45 border-b-2 border-r-2 border-ink-muted transition-transform group-open:translate-y-0.5 group-open:-rotate-[135deg]"
        />
      </summary>
      <div className="grid gap-4 px-6 pb-6">{children}</div>
    </details>
  );
}

export function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="whitespace-nowrap rounded-full bg-soft px-2.5 py-1 text-[0.7rem] font-bold uppercase tracking-[0.08em] text-ink-muted">
      {children}
    </span>
  );
}

export function Note({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('text-sm text-ink-muted', className)}>{children}</p>;
}

/** Label/value rows with hairlines. */
export function KeyValues({ rows }: { rows: readonly (readonly [ReactNode, ReactNode])[] }) {
  return (
    <dl className="m-0 grid text-sm">
      {rows.map(([k, v], i) => (
        <div key={i} className="flex justify-between gap-3 border-b border-line py-2 last:border-0">
          <dt className="text-ink-muted">{k}</dt>
          <dd className="tabular m-0 text-right font-semibold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  small,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  small?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-full bg-soft p-1">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={cn(
            'flex-1 rounded-full font-semibold text-ink-muted transition-colors',
            small ? 'min-h-8 text-xs' : 'min-h-9 text-sm',
            v === value && 'bg-surface text-ink shadow-sm',
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

const INPUT =
  'tabular h-9 w-full rounded-[10px] border border-line bg-surface px-2 text-right text-sm font-semibold text-ink placeholder:font-normal placeholder:italic placeholder:text-ink-muted focus:border-accent focus:outline-none';

/** Number field: empty means "automatic" (the grey placeholder) or "not entered". */
export function NumberInput({
  value,
  onChange,
  placeholder,
  label,
  className,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  placeholder?: string;
  label: string;
  className?: string;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  return (
    <input
      inputMode="decimal"
      aria-label={label}
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parsePrice(e.target.value));
      }}
      className={cn(INPUT, className)}
    />
  );
}

/** Price field: shows "X" until filled in; an entered price is shown as 3000.00 when the field is left. */
export function PriceInput({
  value,
  onChange,
  label,
  placeholder = 'X',
  className,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  label: string;
  placeholder?: string;
  className?: string;
}) {
  const [text, setText] = useState(value == null ? '' : value.toFixed(2));
  return (
    <input
      inputMode="decimal"
      aria-label={label}
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parsePrice(e.target.value));
      }}
      onBlur={() => {
        const v = parsePrice(text);
        setText(v == null ? '' : v.toFixed(2));
      }}
      className={cn(INPUT, className)}
    />
  );
}

export const SELECT =
  'h-9 w-full rounded-[10px] border border-line bg-surface px-2 text-sm font-semibold text-ink focus:border-accent focus:outline-none';

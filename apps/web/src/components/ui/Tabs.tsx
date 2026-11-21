'use client';

import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface TabItem<T extends string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
}

/**
 * Accessible tabs (ARIA tablist, arrow keys / Home / End).
 * `segmented`: boxed toggle (Talsinki "All / Vacant"). `underline`: large labels with an underline
 * for the active one (Talsinki building tabs) — used for the admin detail tabs.
 */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  variant = 'underline',
  label,
  className,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  variant?: 'segmented' | 'underline';
  /** Accessible name for the tab list. */
  label: string;
  className?: string;
}) {
  const baseId = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const pos = enabled.indexOf(index);
    let next: number | undefined;
    if (e.key === 'ArrowRight') next = enabled[(pos + 1) % enabled.length];
    if (e.key === 'ArrowLeft') next = enabled[(pos - 1 + enabled.length) % enabled.length];
    if (e.key === 'Home') next = enabled[0];
    if (e.key === 'End') next = enabled[enabled.length - 1];
    if (next === undefined) return;
    e.preventDefault();
    refs.current[next]?.focus();
    onChange(items[next]!.value);
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        variant === 'segmented' ? 'inline-flex border border-ink' : 'flex flex-wrap gap-x-8 gap-y-2',
        className,
      )}
    >
      {items.map((it, i) => {
        const selected = it.value === value;
        return (
          <button
            key={it.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            id={`${baseId}-tab-${it.value}`}
            role="tab"
            type="button"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            disabled={it.disabled}
            onClick={() => onChange(it.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              'transition-colors disabled:cursor-not-allowed disabled:opacity-40',
              variant === 'segmented'
                ? cn(
                    'flex-1 whitespace-nowrap px-3 py-2 font-mono text-sm tracking-label',
                    i > 0 && 'border-l border-ink',
                    selected ? 'bg-surface text-ink' : 'text-ink-muted hover:text-ink',
                  )
                : cn(
                    'relative pb-2 font-display text-2xl italic',
                    selected
                      ? 'text-ink after:absolute after:inset-x-1/3 after:-bottom-px after:h-[2px] after:bg-ink'
                      : 'text-ink-muted hover:text-ink',
                  ),
            )}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

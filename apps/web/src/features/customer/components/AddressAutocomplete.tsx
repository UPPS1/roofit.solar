'use client';

// Address autocomplete (FE-1.2), WAI-ARIA 1.2 combobox with a listbox popup:
// type ≥ 3 characters → suggestions after 250 ms · ↑/↓ move · Enter picks · Esc closes (second Esc clears).
import type { AddressSuggestion } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { describedBy, Field } from '@/components/ui/Field';
import { Spinner } from '@/components/ui/Spinner';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { ADDRESS_MIN_CHARS, useAddressSearch } from '../api/addresses';

export interface AddressAutocompleteProps {
  /** The chosen address, or null while the customer is still typing. */
  value: AddressSuggestion | null;
  onSelect: (address: AddressSuggestion) => void;
  /** Called when the text no longer matches the chosen address. */
  onClear: () => void;
  error?: ReactNode;
  autoFocus?: boolean;
  className?: string;
}

/** "<street and number>, <village>, <parish>" → ["<street and number>", "<village>, <parish>"] */
function splitLabel(label: string): [string, string] {
  const i = label.indexOf(',');
  return i < 0 ? [label, ''] : [label.slice(0, i), label.slice(i + 1).trim()];
}

export function AddressAutocomplete({
  value,
  onSelect,
  onClear,
  error,
  autoFocus,
  className,
}: AddressAutocompleteProps) {
  const t = useTranslations('customer.address');
  const tc = useTranslations('common.states');
  const id = useId();
  const listboxId = `${id}-listbox`;
  const optionId = (i: number) => `${id}-option-${i}`;

  const [text, setText] = useState(value?.label ?? '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  // The chosen address can arrive after mount (flow state restored from sessionStorage).
  useEffect(() => {
    if (value) setText(value.label);
  }, [value]);

  const search = useAddressSearch(text);
  const items = search.enabled ? (search.data ?? []) : [];
  const typedEnough = text.trim().length >= ADDRESS_MIN_CHARS;
  const busy = search.settling || search.isFetching;

  type View = 'idle' | 'loading' | 'error' | 'empty' | 'list';
  let view: View = 'idle';
  if (typedEnough) {
    if (items.length > 0 && !search.isError) view = 'list';
    else if (busy) view = 'loading';
    else if (search.isError) view = 'error';
    else if (search.isSuccess) view = 'empty';
  }
  const expanded = open && view !== 'idle';
  const listShown = expanded && view === 'list';
  const activeIndex = listShown && active < items.length ? active : -1;

  const errorText =
    search.error instanceof ApiError && search.error.status === 429
      ? tc('rateLimited', { seconds: search.error.retryAfterS ?? 60 })
      : t('error');

  const statusText =
    view === 'loading'
      ? t('loading')
      : view === 'error'
        ? errorText
        : view === 'empty'
          ? t('empty')
          : view === 'list'
            ? t('results', { count: items.length })
            : '';

  function choose(a: AddressSuggestion) {
    setText(a.label);
    setOpen(false);
    setActive(-1);
    onSelect(a);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    const n = items.length;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setOpen(true);
        if (listShown && n > 0) setActive((i) => (i + 1) % n);
        break;
      case 'ArrowUp':
        e.preventDefault();
        setOpen(true);
        if (listShown && n > 0) setActive((i) => (i <= 0 ? n - 1 : i - 1));
        break;
      case 'Enter': {
        if (!listShown || n === 0) return; // let the form submit
        e.preventDefault();
        const picked = items[activeIndex >= 0 ? activeIndex : 0];
        if (picked) choose(picked);
        break;
      }
      case 'Escape':
        if (expanded) {
          e.preventDefault();
          setOpen(false);
          setActive(-1);
        } else if (text) {
          e.preventDefault();
          setText('');
          if (value) onClear();
        }
        break;
      case 'Tab':
        setOpen(false);
        break;
    }
  }

  return (
    <Field id={id} label={t('label')} hint={t('hint')} error={error} className={className}>
      <div className="relative">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={listShown}
          aria-controls={listboxId}
          aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, t('hint'))}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          autoFocus={autoFocus}
          placeholder={t('placeholder')}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(-1);
            if (value && e.target.value !== value.label) onClear();
          }}
          onKeyDown={onKeyDown}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          className={cn(
            'h-14 w-full rounded-xl border bg-surface pl-4 pr-12 text-lg placeholder:text-ink-muted/70',
            'focus:border-ink focus:outline-none focus-visible:outline-accent',
            error ? 'border-danger' : 'border-line',
          )}
        />
        {open && typedEnough && busy && (
          <Spinner className="pointer-events-none absolute inset-y-0 right-4 text-ink-muted" />
        )}

        <ul
          id={listboxId}
          role="listbox"
          aria-label={t('label')}
          hidden={!listShown}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-auto rounded-xl border border-line bg-surface shadow-[0_12px_32px_-16px_rgb(22_22_22/0.45)]"
        >
          {items.map((a, i) => {
            const [main, rest] = splitLabel(a.label);
            return (
              <li
                key={a.id}
                id={optionId(i)}
                role="option"
                aria-selected={i === activeIndex}
                // Keep focus in the input so the click doesn't close the list first.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(a)}
                onMouseMove={() => active !== i && setActive(i)}
                className={cn(
                  'flex cursor-pointer flex-col border-b border-line px-4 py-2.5 last:border-b-0',
                  i === activeIndex && 'bg-accent/15',
                )}
              >
                <span className="font-medium">{main}</span>
                {rest && <span className="text-sm text-ink-muted">{rest}</span>}
              </li>
            );
          })}
        </ul>

        {expanded && view !== 'list' && (
          <div
            className={cn(
              'absolute inset-x-0 top-full z-20 mt-1 border bg-surface px-4 py-3 text-sm',
              view === 'error' ? 'border-danger text-danger' : 'border-line text-ink-muted',
            )}
          >
            {statusText}
          </div>
        )}
      </div>
      <p role="status" className="sr-only">
        {expanded ? statusText : ''}
      </p>
    </Field>
  );
}

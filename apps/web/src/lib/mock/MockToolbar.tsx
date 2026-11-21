'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { MOCK_SCENARIOS, readScenario, writeScenario, type MockScenario } from './config';

/** Floating scenario switcher, visible only in mock mode (bottom-right). */
export function MockToolbar() {
  const t = useTranslations('common.mock');
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [scenario, setScenario] = useState<MockScenario>('happy');

  useEffect(() => setScenario(readScenario()), []);

  const choose = (s: MockScenario) => {
    writeScenario(s);
    setScenario(s);
    void queryClient.invalidateQueries();
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 font-mono text-xs" data-testid="mock-toolbar">
      {open ? (
        <div className="w-56 border border-ink bg-surface p-3 shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <span className="tracking-label text-ink-muted">{t('title')}</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t('close')}
              className="hover:text-accent-strong"
            >
              ✕
            </button>
          </div>
          <fieldset>
            <legend className="sr-only">{t('scenario')}</legend>
            {MOCK_SCENARIOS.map((s) => (
              <label key={s} className="flex cursor-pointer items-center gap-2 py-1">
                <input
                  type="radio"
                  name="mock-scenario"
                  value={s}
                  checked={scenario === s}
                  onChange={() => choose(s)}
                  className="accent-[rgb(var(--accent))]"
                />
                <span className={cn(scenario === s && 'text-ink', scenario !== s && 'text-ink-muted')}>
                  {t(`scenarios.${s}`)}
                </span>
              </label>
            ))}
          </fieldset>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 border border-ink bg-surface px-3 py-2 hover:bg-paper"
        >
          <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
          {t('badge', { scenario: t(`scenarios.${scenario}`) })}
        </button>
      )}
    </div>
  );
}

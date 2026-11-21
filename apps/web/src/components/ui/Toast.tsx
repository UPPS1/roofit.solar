'use client';

import { useTranslations } from 'next-intl';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Tone = 'info' | 'success' | 'error';
interface ToastItem {
  id: number;
  tone: Tone;
  message: ReactNode;
}

const ToastContext = createContext<((message: ReactNode, tone?: Tone) => void) | null>(null);

/** Small notifications, bottom-left (the mock toolbar lives bottom-right). Auto-dismiss after 5 s. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useTranslations('common.actions');
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const show = useCallback(
    (message: ReactNode, tone: Tone = 'info') => {
      const id = nextId.current++;
      setItems((xs) => [...xs, { id, tone, message }]);
      setTimeout(() => dismiss(id), 5000);
    },
    [dismiss],
  );
  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 left-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.tone === 'error' ? 'alert' : 'status'}
            className={cn(
              'pointer-events-auto flex items-start justify-between gap-3 border bg-surface px-4 py-3 shadow-sm',
              item.tone === 'error'
                ? 'border-danger'
                : item.tone === 'success'
                  ? 'border-success'
                  : 'border-ink',
            )}
          >
            <span className="text-[15px]">{item.message}</span>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              className="font-mono text-xs text-ink-muted hover:text-ink"
              aria-label={t('close')}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}

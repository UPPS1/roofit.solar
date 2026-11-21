'use client';

// Demo helper: switch between the Roofit staff view and the customer's view of the same request.
// Mock mode only: the admin area works only against the mocks until BE-7, and real customers must never
// see a link to it. The customer tokens come from the contract fixtures through a dynamic import, so they
// never reach a non-mock build. Outside mock mode the header shows `fallback` instead.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { MOCK_ENABLED } from '@/lib/mock/config';

export type View = 'admin' | 'customer';
type Tokens = Record<string, string>;

/** The demo request (Pilliroo tn 11 fixture) the admin link opens when the page has no request. */
export const DEMO_REQUEST_ID = '435acb8b-8214-424d-a053-dd3ddaf5fb43';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const ADMIN_DETAIL = new RegExp(`^/admin/paringud/(${UUID})/?$`, 'i');
const CUSTOMER_STATUS = new RegExp(`^/paring/(${UUID})/?$`, 'i');

/**
 * Where each view's link goes from `pathname`: the same request in the other view when the page shows
 * one (the customer link needs its token), otherwise the demo request (admin) or the home page (customer).
 */
export function viewHrefs(pathname: string, tokens: Tokens): Record<View, string> {
  const id = ADMIN_DETAIL.exec(pathname)?.[1] ?? CUSTOMER_STATUS.exec(pathname)?.[1];
  const token = id ? tokens[id] : undefined;
  return {
    admin: `/admin/paringud/${id ?? DEMO_REQUEST_ID}`,
    customer: id && token ? `/paring/${id}?token=${encodeURIComponent(token)}` : '/',
  };
}

const VIEWS: View[] = ['admin', 'customer'];

export function ViewSwitcher({
  current,
  fallback,
  onDark = false,
}: {
  current: View;
  fallback: ReactNode;
  /** On the dark navigation bar (House X header). */
  onDark?: boolean;
}) {
  const t = useTranslations('common.viewSwitcher');
  const pathname = usePathname();
  const [tokens, setTokens] = useState<Tokens>({});

  useEffect(() => {
    if (!MOCK_ENABLED) return;
    let cancelled = false;
    import('@roofit/contracts/fixtures/request-tokens.json')
      .then((m) => !cancelled && setTokens(m.default as Tokens))
      .catch((err: unknown) => console.warn('[mock] request tokens not loaded', err));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!MOCK_ENABLED) return <>{fallback}</>;

  const hrefs = viewHrefs(pathname, tokens);
  return (
    <nav
      aria-label={t('label')}
      className={cn(
        'inline-flex overflow-hidden rounded-full border text-xs font-semibold',
        onDark ? 'border-white/30' : 'border-line',
      )}
    >
      {VIEWS.map((view) => {
        const cls = 'px-3.5 py-1.5 transition-colors';
        return view === current ? (
          <span
            key={view}
            aria-current="page"
            className={cn(cls, onDark ? 'bg-white text-graphite' : 'bg-accent text-white')}
          >
            {t(view)}
          </span>
        ) : (
          <Link
            key={view}
            href={hrefs[view]}
            className={cn(cls, onDark ? 'text-white/75 hover:text-white' : 'text-ink-muted hover:text-ink')}
          >
            {t(view)}
          </Link>
        );
      })}
    </nav>
  );
}

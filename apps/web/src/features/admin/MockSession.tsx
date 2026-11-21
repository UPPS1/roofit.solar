'use client';

// TODO(FE-5): remove when the login page exists. FE-5 was skipped for the hackathon (STATUS.md), so in
// mock mode the admin area signs in with the mock's own test account before rendering. The account comes
// from @roofit/contracts/mocks through a dynamic import, so it never reaches a non-mock build.
// Outside mock mode this is a pass-through and the API's 401 handling applies.
import { useTranslations } from 'next-intl';
import { useEffect, useState, type ReactNode } from 'react';
import { Spinner } from '@/components/ui/Spinner';
import { api } from '@/lib/api';
import { MOCK_ENABLED } from '@/lib/mock/config';

export function MockSession({ children }: { children: ReactNode }) {
  const t = useTranslations('admin.shell');
  const [ready, setReady] = useState(!MOCK_ENABLED);

  useEffect(() => {
    if (!MOCK_ENABLED) return;
    let cancelled = false;
    import('@roofit/contracts/mocks')
      .then(({ MOCK_LOGIN }) => api.POST('/v1/auth/login', { body: MOCK_LOGIN }))
      .catch((err: unknown) => console.warn('[mock] admin auto-login failed', err))
      .finally(() => !cancelled && setReady(true));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) {
    return (
      <div className="flex flex-1 items-center justify-center py-24">
        <Spinner label={t('mockSession')} />
      </div>
    );
  }
  return <>{children}</>;
}

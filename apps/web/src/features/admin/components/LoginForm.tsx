'use client';

// FE-5.1 (minimal): staff sign-in. POST /v1/auth/login sets the httpOnly `rf_session` cookie, then we go
// back to the admin page that sent us here (`?next=`, only /admin paths, so it cannot redirect elsewhere).
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { api, ApiError, unwrap } from '@/lib/api';
import { DEMO_REQUEST_ID } from '@/features/demo/ViewSwitcher';

/** Where to go after signing in: `next` when it is an admin path, otherwise the demo request. */
export function safeNext(next: string | null | undefined): string {
  if (next && next.startsWith('/admin') && !next.startsWith('/admin/login') && !next.startsWith('//'))
    return next;
  return `/admin/paringud/${DEMO_REQUEST_ID}`;
}

export function LoginForm({ next }: { next: string | null }) {
  const t = useTranslations('admin.login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const login = useMutation({
    mutationFn: (body: { email: string; password: string }) => unwrap(api.POST('/v1/auth/login', { body })),
    // Full navigation, so the admin layout starts with the new session cookie.
    onSuccess: () => window.location.assign(safeNext(next)),
    onError: (err) => setError(err instanceof ApiError && err.status === 401 ? t('invalid') : t('failed')),
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError(t('required'));
      return;
    }
    setError(null);
    login.mutate({ email: email.trim(), password });
  };

  return (
    <form onSubmit={onSubmit} noValidate className="flex w-full max-w-sm flex-col gap-5">
      <Input
        label={t('email')}
        type="email"
        name="email"
        autoComplete="username"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Input
        label={t('password')}
        type="password"
        name="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" loading={login.isPending} className="self-start">
        {t('submit')}
      </Button>
    </form>
  );
}

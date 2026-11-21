import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LoginForm } from '@/features/admin/components/LoginForm';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: `${t('loginTitle')} · ${t('title')}` };
}

// FE-5.1 (minimal): /admin/login?next=/admin/... — admin pages send a 401 here (src/lib/query.tsx).
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const [{ next }, t] = await Promise.all([searchParams, getTranslations('admin.login')]);
  return (
    <div className="flex flex-col gap-8 pt-10">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-5xl italic">{t('title')}</h1>
        <p className="text-ink-muted">{t('lead')}</p>
      </div>
      <LoginForm next={typeof next === 'string' ? next : null} />
    </div>
  );
}

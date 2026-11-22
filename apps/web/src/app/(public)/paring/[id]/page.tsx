import { PageContainer } from '@/components/layout/PageContainer';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { StatusStep } from '@/features/customer/components/StatusStep';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customer.meta');
  // The token is a secret link: keep it out of search engines and referrers.
  return {
    title: `${t('statusTitle')} · House X`,
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

// Step 4: request status (FE-4). /paring/{id}?token=… — the token comes from the 202 response.
export default async function StatusPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const [{ id }, { token }] = await Promise.all([params, searchParams]);
  return (
    <PageContainer>
      <StatusStep requestId={id} token={typeof token === 'string' ? token : null} />
    </PageContainer>
  );
}

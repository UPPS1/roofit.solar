import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PageContainer } from '@/components/layout/PageContainer';
import { AddressStep } from '@/features/customer/components/AddressStep';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customer.meta');
  return { title: `${t('addressTitle')} · House X` };
}

// Step 1: address and building.
export default function AddressPage() {
  return (
    <PageContainer>
      <AddressStep />
    </PageContainer>
  );
}

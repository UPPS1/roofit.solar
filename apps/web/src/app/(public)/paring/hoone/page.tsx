import { PageContainer } from '@/components/layout/PageContainer';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { BuildingStep } from '@/features/customer/components/BuildingStep';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customer.meta');
  return { title: `${t('buildingTitle')} · House X` };
}

// Step 2: confirm the building (FE-2). Needs an address from step 1, otherwise back to /.
export default function BuildingPage() {
  return (
    <PageContainer>
      <BuildingStep />
    </PageContainer>
  );
}

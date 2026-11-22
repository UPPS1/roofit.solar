import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PageContainer } from '@/components/layout/PageContainer';
import { PhotosStep } from '@/features/customer/components/PhotosStep';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customer.meta');
  return { title: `${t('photosTitle')} · House X` };
}

// Step 2: photos of the building (optional).
export default function PhotosPage() {
  return (
    <PageContainer>
      <PhotosStep />
    </PageContainer>
  );
}

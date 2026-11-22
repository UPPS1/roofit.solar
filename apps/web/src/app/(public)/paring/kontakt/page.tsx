import { PageContainer } from '@/components/layout/PageContainer';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ContactStep } from '@/features/customer/components/ContactStep';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customer.meta');
  return { title: `${t('contactTitle')} · House X` };
}

// Step 3: contact details (FE-3). Needs an address and a building decision from steps 1–2.
export default function ContactPage() {
  return (
    <PageContainer>
      <ContactStep />
    </PageContainer>
  );
}

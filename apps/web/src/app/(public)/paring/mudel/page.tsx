import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PlannerStep } from '@/features/customer/planner/PlannerStep';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customer.meta');
  return { title: `${t('plannerTitle')} · House X` };
}

// Step 3: the 3D roof planner (full width: model + side panel).
export default function PlannerPage() {
  return <PlannerStep />;
}

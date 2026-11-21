import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequestDetail } from '@/features/admin/components/RequestDetail';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: `${t('detailTitle')} · ${t('title')}` };
}

// FE-6: one request with its roof measurement (map, 3D, tables).
export default async function RequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RequestDetail requestId={id} />;
}

import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AdminBuilder } from '@/features/admin/components/AdminBuilder';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('builder.meta');
  return { title: t('title') };
}

/** The builder view of a request: 3D with point-to-point measuring, walls and openings in metres. */
export default async function BuilderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminBuilder requestId={id} />;
}

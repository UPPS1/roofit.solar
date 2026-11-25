'use client';

// The builder view of one request (admin): its current measurement, layout and facade reading.
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { hasVertexHeights } from '@/components/roof/plan-geometry';
import { BuilderView } from '@/features/builder/BuilderView';
import { ApiError } from '@/lib/api';
import { useRequestFacade, useRoofRequest } from '../api/request-detail';

export function AdminBuilder({ requestId }: { requestId: string }) {
  const t = useTranslations('builder');
  const td = useTranslations('admin.detail');
  const tc = useTranslations('common');
  const query = useRoofRequest(requestId);
  const facade = useRequestFacade(requestId);

  if (query.isPending) {
    return (
      <div className="flex flex-1 items-center justify-center py-24">
        <Spinner label={tc('states.loading')} />
      </div>
    );
  }
  if (query.isError) {
    return query.error instanceof ApiError && query.error.status === 404 ? (
      <EmptyState title={td('notFound')} className="mt-10" />
    ) : (
      <ErrorState className="mt-10" title={td('loadError')} />
    );
  }
  const r = query.data;
  if (!r.measurement || !hasVertexHeights(r.measurement)) {
    return <EmptyState title={t('noMeasurement')} className="mt-10" />;
  }
  return (
    <BuilderView
      address={r.address.label}
      measurement={r.measurement}
      layout={r.layout}
      facade={facade.data ?? null}
      back={
        <Link href={`/admin/paringud/${r.id}`} className="text-sm underline underline-offset-4">
          {t('back')}
        </Link>
      }
    />
  );
}

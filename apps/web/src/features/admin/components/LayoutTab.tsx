'use client';

// "Paigutus" tab (FE-7): parameters + "Arvuta uuesti" (FE-7.1) and the result (FE-7.2): panels on the
// roof map, summary, per-facet table, production method and assumptions. Facet selection is shared.
import { zodResolver } from '@hookform/resolvers/zod';
import type { PanelLayout, Product, RoofMeasurement } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/Table';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/api';
import { formatAngle, formatArea, formatCount, formatKwh, formatKwp } from '@/lib/format';
import { useProducts } from '../api/layout';
import {
  formDefaults,
  layoutFormSchema,
  serverField,
  SETBACK_KEYS,
  toLayoutParams,
  type LayoutFormInput,
  type LayoutFormValues,
} from '../layout-form';
import type { LayoutRecompute, RoofSource } from '../roof-source';
import { RoofMap } from './RoofMap';

type ErrorKey = 'product' | 'number' | 'range' | 'noFacets';

function ParamsForm({
  recompute,
  measurement,
  layout,
  products,
}: {
  recompute: LayoutRecompute;
  measurement: RoofMeasurement;
  layout: PanelLayout | null;
  products: readonly Product[];
}) {
  const t = useTranslations('admin.layout');
  const t3 = useTranslations('admin.view3d');
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    getValues,
    setValue,
    formState: { errors, isDirty },
  } = useForm<LayoutFormInput, unknown, LayoutFormValues>({
    resolver: zodResolver(layoutFormSchema),
    defaultValues: formDefaults(layout, products),
    mode: 'onTouched',
  });
  const auto = watch('auto');

  const fieldError = (name: keyof LayoutFormInput) => {
    const e = errors[name];
    if (!e?.message) return undefined;
    return e.type === 'server' ? e.message : t(`errors.${e.message as ErrorKey}`);
  };

  async function onSubmit(values: LayoutFormValues) {
    setFormError(null);
    try {
      const next = await recompute.mutateAsync(toLayoutParams(values));
      reset(formDefaults(next, products));
      toast(
        t('done', {
          panels: t3('panelCount', { count: next.totals.panelCount }),
          kwp: formatKwp(next.totals.kwp),
        }),
        'success',
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setFormError(t('errors.conflict', { message: err.problem?.title ?? '' }));
      } else if (err instanceof ApiError && err.status === 422) {
        const rest: string[] = [];
        for (const [path, message] of Object.entries(err.fieldErrors)) {
          const field = serverField(path);
          if (field) setError(field, { type: 'server', message });
          else rest.push(message);
        }
        if (rest.length || Object.keys(err.fieldErrors).length === 0)
          setFormError(rest.join(' ') || t('errors.generic'));
      } else {
        setFormError(t('errors.generic'));
      }
    }
  }

  const included = layout?.perFacet.filter((p) => p.included).map((p) => p.facetId) ?? [];

  return (
    <Card title={t('params')} className="self-start">
      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="flex flex-col gap-5"
        data-testid="layout-form"
      >
        <Select
          label={t('product')}
          options={products.map((p) => ({ value: p.id, label: `${p.name} · ${p.powerWp} W` }))}
          error={fieldError('productId')}
          {...register('productId')}
        />
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 font-mono text-xs tracking-label text-ink-muted">{t('setbacks')}</legend>
          <div className="grid grid-cols-2 gap-3">
            {SETBACK_KEYS.map((k) => (
              <Input
                key={k}
                label={t(`setback.${k}`)}
                unit="m"
                inputMode="decimal"
                error={fieldError(k)}
                {...register(k)}
              />
            ))}
          </div>
        </fieldset>
        <Select
          label={t('mounting')}
          options={(['along_slope', 'across_slope'] as const).map((m) => ({
            value: m,
            label: t(`mountingOption.${m}`),
          }))}
          {...register('mounting')}
        />
        <Input
          label={t('minFacetArea')}
          unit="m²"
          inputMode="decimal"
          error={fieldError('minFacetAreaM2')}
          {...register('minFacetAreaM2')}
        />
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 font-mono text-xs tracking-label text-ink-muted">{t('facets')}</legend>
          <Checkbox
            label={t('auto')}
            {...register('auto', {
              // Turning automatic off starts from the facets that are in the current layout.
              onChange: (e: { target: { checked: boolean } }) => {
                if (!e.target.checked && getValues('includeFacetIds').length === 0)
                  setValue('includeFacetIds', included, { shouldDirty: true });
              },
            })}
          />
          {!auto && (
            <div className="grid grid-cols-2 gap-2 pl-6">
              {measurement.facets.map((f) => (
                <Checkbox
                  key={f.id}
                  label={<span className="font-mono">{f.id}</span>}
                  value={f.id}
                  {...register('includeFacetIds')}
                />
              ))}
            </div>
          )}
          {fieldError('includeFacetIds') && (
            <p className="text-sm text-danger">{fieldError('includeFacetIds')}</p>
          )}
        </fieldset>

        {formError && <ErrorState title={formError} />}
        {isDirty && !recompute.isPending && <p className="text-sm text-warning">{t('dirty')}</p>}
        <Button
          type="submit"
          variant="accent"
          trailingArrow
          loading={recompute.isPending}
          className="[&>svg]:text-ink"
        >
          {t('recalculate')}
        </Button>
      </form>
    </Card>
  );
}

function LayoutResult({
  r,
  selected,
  onSelect,
  products,
}: {
  r: RoofSource;
  selected: string | null;
  onSelect: (id: string) => void;
  products: readonly Product[];
}) {
  const t = useTranslations('admin.layout');
  const tt = useTranslations('admin.tables');
  const tc = useTranslations('common');
  const m = r.measurement;
  const layout = r.layout;
  const facetById = new Map(m.facets.map((f) => [f.id, f]));
  const product = products.find((p) => p.id === layout?.productId);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {layout ? (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="layout-summary">
          {[
            { label: t('panels'), value: formatCount(layout.totals.panelCount) },
            { label: t('power'), value: formatKwp(layout.totals.kwp) },
            { label: t('production'), value: formatKwh(layout.totals.annualKwh) },
            { label: t('usableArea'), value: formatArea(layout.totals.usableAreaM2) },
          ].map((s) => (
            <div
              key={s.label}
              className="flex flex-col gap-1 rounded-panel border border-ink/80 bg-surface p-4"
            >
              <dt className="font-mono text-xs tracking-label text-ink-muted">{s.label}</dt>
              <dd className="tabular font-display text-3xl leading-none">{s.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <EmptyState title={t('noLayout')} />
      )}

      <RoofMap
        measurement={m}
        layout={layout}
        selectedFacetId={selected}
        onSelectFacet={onSelect}
        className="h-[52vh] min-h-[320px] rounded-panel border border-ink/80 bg-surface p-4 lg:h-[480px]"
      />

      {layout && (
        <>
          <section className="flex flex-col gap-3">
            <h3 className="font-mono text-xs tracking-label text-ink-muted">
              {t('perFacet')}
              {product && <span className="ml-2 normal-case text-ink">· {product.name}</span>}
            </h3>
            <div className="overflow-x-auto">
              <Table data-testid="layout-table">
                <THead>
                  <TR>
                    <TH>{tt('facet')}</TH>
                    <TH>{tt('orientation')}</TH>
                    <TH numeric>{tt('pitch')}</TH>
                    <TH>{t('included')}</TH>
                    <TH numeric>{t('panels')}</TH>
                    <TH numeric>{t('power')}</TH>
                    <TH numeric>{t('production')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {layout.perFacet.map((p) => {
                    const f = facetById.get(p.facetId);
                    return (
                      <TR
                        key={p.facetId}
                        selected={p.facetId === selected}
                        onClick={() => onSelect(p.facetId)}
                        className="cursor-pointer hover:bg-ink/5"
                      >
                        <TD className="font-mono">{p.facetId}</TD>
                        <TD>{f && f.orientation !== 'FLAT' ? tc(`orientation.${f.orientation}`) : '—'}</TD>
                        <TD numeric>{formatAngle(f?.pitchDeg)}</TD>
                        <TD>
                          {p.included ? (
                            t('yes')
                          ) : (
                            <span className="text-ink-muted">
                              {tc(`excludedReason.${p.excludedReason ?? 'EXCLUDED_BY_USER'}`)}
                            </span>
                          )}
                        </TD>
                        <TD numeric>{formatCount(p.panelCount)}</TD>
                        <TD numeric>{formatKwp(p.kwp)}</TD>
                        <TD numeric>{formatKwh(p.annualKwh)}</TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            </div>
          </section>
          <section className="flex flex-col gap-2 border-t border-line pt-4">
            <h3 className="flex items-center gap-2 font-mono text-xs tracking-label text-ink-muted">
              {t('method')}
              <Badge tone={layout.production.method === 'pvgis' ? 'success' : 'neutral'}>
                {t(`methodName.${layout.production.method}`)}
              </Badge>
            </h3>
            <p className="max-w-3xl text-sm text-ink-muted">{layout.production.assumptions}</p>
          </section>
        </>
      )}
    </div>
  );
}

export function LayoutTab({
  r,
  recompute,
  selected,
  onSelect,
}: {
  r: RoofSource;
  recompute: LayoutRecompute;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const tc = useTranslations('common');
  const products = useProducts();

  if (products.isPending) {
    return (
      <div className="flex justify-center py-16">
        <Spinner label={tc('states.loading')} />
      </div>
    );
  }
  if (products.isError) {
    return (
      <ErrorState
        title={tc('states.error')}
        action={
          <Button size="sm" variant="secondary" onClick={() => void products.refetch()}>
            {tc('actions.retry')}
          </Button>
        }
      />
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <ParamsForm
        recompute={recompute}
        measurement={r.measurement}
        layout={r.layout}
        products={products.data}
      />
      <LayoutResult r={r} selected={selected} onSelect={onSelect} products={products.data} />
    </div>
  );
}

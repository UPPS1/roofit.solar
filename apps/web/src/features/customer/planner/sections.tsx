'use client';

// The planner's side panel sections. State lives in PlannerStep; these only show it and report changes.
import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { PointSurface } from '@/components/roof/Roof3D';
import type { Vec3 } from '@/components/roof/plan-geometry';
import { measureParts } from '@/components/roof/plan-geometry';
import { cn } from '@/lib/cn';
import {
  formatAngle,
  formatArea,
  formatCount,
  formatKwh,
  formatKwp,
  formatLength,
  formatNumber,
} from '@/lib/format';
import { CATALOG, MANUFACTURERS, ROOFIT_SPECS, type CatalogProduct, type CatalogVariant } from './catalog';
import {
  eur,
  GUTTER_UNITS,
  mainPitch,
  polygonArea,
  type GutterOverrides,
  type GutterPart,
  type GutterResult,
  type InstallInput,
  type InstallResult,
  type SolarQuantities,
} from './calc';
import { KeyValues, Note, NumberInput, PriceInput, SELECT, Segmented, Tag } from './parts';

// ---------------- your roof ----------------

export function RoofSummary({ m, q }: { m: RoofMeasurement; q: SolarQuantities }) {
  const t = useTranslations('customer.planner.roof');
  const e = m.totals.edgeLengthsM;
  const more: [string, string][] = [
    [t('faces'), formatCount(m.totals.facetCount)],
    [t('planArea'), formatArea(m.totals.areaPlanM2)],
    [t('ridges'), formatLength(e.ridge)],
    [t('hips'), formatLength(e.hip)],
    [t('valleys'), formatLength(e.valley)],
    [t('eaves'), formatLength(m.drainage.gutterLengthM)],
    [t('rakes'), formatLength(e.rake)],
    [t('walls'), formatLength(e.wall)],
    [t('downpipes'), formatCount(m.drainage.downpipes)],
    [
      t('eaveHeight'),
      `${formatLength(m.building.eaveHeightM)}${m.building.eaveHeightEstimated ? ` · ${t('estimated')}` : ''}`,
    ],
    [t('ridgeHeight'), formatLength(m.building.ridgeHeightM)],
  ];
  return (
    <>
      <dl className="m-0 grid grid-cols-2 gap-x-5 gap-y-4">
        <Metric label={t('totalArea')} value={formatArea(m.totals.areaSlopedM2)} />
        <Metric label={t('pitch')} value={formatAngle(mainPitch(m))} />
        <Metric label={t('material')} value={formatArea(q.materialM2)} />
        <Metric label={t('cost')} value="X" />
      </dl>
      <details className="group/more">
        <summary className="cursor-pointer list-none text-sm font-semibold text-accent-strong [&::-webkit-details-marker]:hidden">
          {t('more')} <span className="group-open/more:hidden">+</span>
          <span className="hidden group-open/more:inline">–</span>
        </summary>
        <div className="pt-2">
          <KeyValues rows={more.filter(([, v]) => v !== formatLength(0))} />
        </div>
      </details>
    </>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
      <dd className="tabular m-0 font-display text-2xl font-bold leading-tight">{value}</dd>
    </div>
  );
}

// ---------------- measure ----------------

export type MeasureRecord =
  | { id: string; n: number; kind: 'distance'; a: Vec3; b: Vec3; saved: boolean }
  | { id: string; n: number; kind: 'surfaces'; facetIds: string[]; saved: boolean }
  | {
      id: string;
      n: number;
      kind: 'points';
      points: { p: Vec3; surface: PointSurface }[];
      closed: boolean;
      saved: boolean;
    };

export type MeasureMode = 'distance' | 'area';
export type AreaMethod = 'surfaces' | 'points';

export function measureValue(r: MeasureRecord, m: RoofMeasurement) {
  if (r.kind === 'distance') {
    const parts = measureParts(r.a, r.b);
    return { text: formatLength(parts.total), estimate: false, parts };
  }
  if (r.kind === 'surfaces') {
    const area = m.facets.filter((f) => r.facetIds.includes(f.id)).reduce((a, f) => a + f.areaSlopedM2, 0);
    return { text: formatArea(area), estimate: false, parts: null };
  }
  const { areaM2, offPlaneM } = polygonArea(r.points.map((x) => x.p));
  const estimate = offPlaneM > 0.15 || r.points.some((x) => x.surface !== 'roof');
  return { text: `${estimate ? '≈ ' : ''}${formatArea(areaM2)}`, estimate, parts: null };
}

export function MeasurePanel({
  m,
  mode,
  method,
  records,
  current,
  demo,
  onMode,
  onMethod,
  onUndo,
  onClear,
  onFinish,
  onSave,
  onDelete,
}: {
  m: RoofMeasurement;
  mode: MeasureMode;
  method: AreaMethod;
  records: readonly MeasureRecord[];
  current: MeasureRecord | null;
  demo: boolean;
  onMode: (m: MeasureMode) => void;
  onMethod: (m: AreaMethod) => void;
  onUndo: () => void;
  onClear: () => void;
  onFinish: () => void;
  onSave: () => void;
  onDelete: (id: string) => void;
}) {
  const t = useTranslations('customer.planner.measure');
  const name = (r: MeasureRecord) => t(r.kind === 'distance' ? 'distanceName' : 'areaName', { n: r.n });
  const unsaved = records.filter((r) => !r.saved);
  const complete = (r: MeasureRecord) =>
    r.kind === 'distance' ||
    (r.kind === 'surfaces' ? r.facetIds.length > 0 : r.closed && r.points.length >= 3);
  const saved = records.filter((r) => r.saved);
  const hint =
    mode === 'distance' ? t('hintDistance') : method === 'surfaces' ? t('hintSurfaces') : t('hintPoints');

  let value: ReactNode = null;
  if (current) {
    if (current.kind === 'points' && current.points.length < 3) {
      value = (
        <em className="not-italic text-sm text-ink-muted">
          {t('pointsCount', { count: current.points.length })}
        </em>
      );
    } else {
      const v = measureValue(current, m);
      const extra =
        current.kind === 'distance'
          ? v.parts && v.parts.vertical > 0.05
            ? t('heightDiff', { length: formatLength(v.parts.vertical) })
            : null
          : current.kind === 'surfaces'
            ? t('surfacesCount', { count: current.facetIds.length })
            : current.closed
              ? t('sloped')
              : t('notClosed');
      value = (
        <>
          <strong className="tabular font-display text-2xl">{v.text}</strong>
          {extra && <em className="not-italic text-sm text-ink-muted">{extra}</em>}
          {v.estimate && <em className="not-italic text-sm text-ink-muted">{t('estimate')}</em>}
        </>
      );
    }
  }

  return (
    <>
      <Segmented
        label={t('mode')}
        value={mode}
        onChange={onMode}
        options={[
          ['distance', t('distance')],
          ['area', t('area')],
        ]}
      />
      {mode === 'area' && (
        <Segmented
          small
          label={t('areaMethod')}
          value={method}
          onChange={onMethod}
          options={[
            ['surfaces', t('surfaces')],
            ['points', t('points')],
          ]}
        />
      )}
      <Note>{hint}</Note>
      {current && (
        <div className="grid gap-0.5 rounded-2xl bg-soft px-4 py-3" aria-live="polite">
          <span className="text-xs font-semibold text-ink-muted">{name(current)}</span>
          {value}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <ActionButton onClick={onUndo} disabled={!unsaved.length}>
          {t('undo')}
        </ActionButton>
        <ActionButton onClick={onClear} disabled={!unsaved.length}>
          {t('clear')}
        </ActionButton>
        {current?.kind === 'points' && !current.closed && current.points.length >= 3 && (
          <ActionButton onClick={onFinish}>{t('finish')}</ActionButton>
        )}
        <ActionButton primary onClick={onSave} disabled={!unsaved.some(complete)}>
          {t('save')}
        </ActionButton>
      </div>
      {saved.length > 0 && (
        <ul className="m-0 grid list-none p-0" aria-label={t('savedList')}>
          {saved.map((r) => (
            <li
              key={r.id}
              className="flex items-center gap-2 border-b border-line py-2 text-sm last:border-0"
            >
              <span className="min-w-0 flex-1">{name(r)}</span>
              <b className="tabular">{measureValue(r, m).text}</b>
              <button
                type="button"
                onClick={() => onDelete(r.id)}
                aria-label={t('delete', { name: name(r) })}
                className="h-7 w-7 rounded-full border border-line text-ink-muted hover:border-ink/40"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <Note className="text-xs">{demo ? t('noteDemo') : t('note')}</Note>
    </>
  );
}

function ActionButton({
  primary,
  children,
  ...rest
}: { primary?: boolean; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      className={cn(
        'min-h-[38px] rounded-full border-2 px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        primary
          ? 'border-transparent bg-accent text-white hover:bg-accent-strong'
          : 'border-ink/20 bg-transparent text-ink hover:border-accent',
      )}
    >
      {children}
    </button>
  );
}

// ---------------- orientation & solar potential ----------------

export function SolarPotential({
  m,
  layout,
  demo,
  selected,
  onSelect,
}: {
  m: RoofMeasurement;
  layout: PanelLayout | null;
  demo: boolean;
  selected: string | null;
  onSelect: (facetId: string | null) => void;
}) {
  const t = useTranslations('customer.planner.solar');
  const td = useTranslations('customer.planner.direction');
  const per = new Map((layout?.perFacet ?? []).map((f) => [f.facetId, f]));
  let total = 0;
  let used = 0;
  for (const f of layout?.perFacet ?? []) {
    if (f.included) {
      total += f.panelCount;
      if (f.panelCount > 0) used++;
    }
  }
  return (
    <>
      <Note>
        {demo && <Tag>{t('demoTag')}</Tag>} {demo ? t('introDemo') : t('intro')}
      </Note>
      <ul className="m-0 grid list-none gap-1.5 p-0">
        {m.facets.map((f, i) => {
          const pf = per.get(f.id);
          const value = !pf
            ? '—'
            : pf.excludedReason
              ? t(`reason.${pf.excludedReason}`)
              : t('panels', { count: pf.panelCount });
          return (
            <li key={f.id}>
              <button
                type="button"
                aria-pressed={selected === f.id}
                onClick={() => onSelect(selected === f.id ? null : f.id)}
                className={cn(
                  'flex w-full items-center justify-between gap-3 rounded-2xl border-2 bg-soft px-3 py-2.5 text-left',
                  selected === f.id ? 'border-accent' : 'border-transparent hover:border-line',
                )}
              >
                <span className="min-w-0">
                  <strong className="text-[0.95rem]">{t('surface', { n: i + 1 })}</strong>
                  <small className="ml-1 text-xs text-ink-muted">{f.id}</small>
                  <span className="tabular block text-[0.82rem] text-ink-muted">
                    {td(f.orientation)}
                    {f.orientation === 'FLAT' ? '' : ` · ${formatAngle(f.azimuthDeg)}`} ·{' '}
                    {t('pitch', { pitch: formatNumber(f.pitchDeg, 1) })} · {formatArea(f.areaSlopedM2)}
                  </span>
                </span>
                <b
                  className={cn(
                    'tabular whitespace-nowrap text-sm',
                    pf?.excludedReason && 'font-semibold text-ink-muted',
                  )}
                >
                  {value}
                </b>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex items-baseline justify-between gap-3 border-t border-line pt-2">
        <span className="text-sm">{t('total')}</span>
        <strong className="tabular font-display text-lg">
          {layout ? t('totalValue', { panels: total, surfaces: used }) : t('noLayout')}
        </strong>
      </div>
    </>
  );
}

// ---------------- products ----------------

export function ProductList({
  productId,
  variantIdx,
  onChoose,
}: {
  productId: string;
  variantIdx: number;
  onChoose: (id: string) => void;
}) {
  const t = useTranslations('customer.planner.products');
  const categories = [...new Set(CATALOG.map((p) => p.category))];
  return (
    <>
      {categories.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {categories.map((c) => (
            <Tag key={c}>{t(`category.${c}`)}</Tag>
          ))}
        </div>
      )}
      <label className="grid gap-1 text-xs font-semibold text-ink-muted">
        {t('manufacturer')}
        <select className={SELECT} defaultValue="roofit" aria-label={t('manufacturer')}>
          <option value="roofit">{MANUFACTURERS.roofit.name}</option>
        </select>
      </label>
      <ul className="m-0 grid list-none gap-1.5 p-0">
        {CATALOG.map((p) => {
          const active = p.id === productId;
          const v = p.variants[active ? variantIdx : 0] ?? p.variants[0]!;
          return (
            <li key={p.id}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onChoose(p.id)}
                className={cn(
                  'grid w-full grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border-2 px-2.5 py-2 text-left',
                  active ? 'border-accent bg-soft' : 'border-transparent hover:bg-soft',
                )}
              >
                <span
                  aria-hidden="true"
                  className="h-11 w-11 rounded-xl"
                  style={{
                    background: `linear-gradient(90deg, transparent 49%, rgb(255 255 255 / .25) 49%, rgb(255 255 255 / .25) 51%, transparent 51%), ${v.hex}`,
                  }}
                />
                <span className="min-w-0">
                  <strong className="block text-[0.95rem] leading-tight">{p.name}</strong>
                  <span className="text-[0.82rem] text-ink-muted">{MANUFACTURERS.roofit.name}</span>
                </span>
                <em className="text-xs font-semibold not-italic text-ink-muted">{t('price')}</em>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function ProductDetail({
  product,
  variant,
  variantIdx,
  q,
  replaced,
  onVariant,
}: {
  product: CatalogProduct;
  variant: CatalogVariant;
  variantIdx: number;
  q: SolarQuantities;
  replaced: string | null;
  onVariant: (i: number) => void;
}) {
  const t = useTranslations('customer.planner.product');
  const blurbKey =
    product.variants.length === 1 && product.variants[0]!.color !== 'black' ? 'coloured' : product.id;
  return (
    <>
      <p className="text-sm text-ink-muted">{MANUFACTURERS.roofit.name}</p>
      {replaced && <Note>{t('replaced', { name: replaced })}</Note>}
      <p className="text-[0.93rem] text-ink-muted">{t(`blurb.${blurbKey as 'nuclick'}`)}</p>
      {product.variants.length > 1 && (
        <div className="grid gap-2">
          <span className="text-sm font-semibold">
            {t('colourChosen', { colour: t(`colourName.${variant.color}`) })}
          </span>
          <div role="group" aria-label={t('colour')} className="flex flex-wrap gap-2">
            {product.variants.map((v, i) => (
              <button
                key={v.color}
                type="button"
                aria-pressed={i === variantIdx}
                aria-label={t(`colourName.${v.color}`)}
                title={t(`colourName.${v.color}`)}
                onClick={() => onVariant(i)}
                style={{ background: v.hex }}
                className={cn(
                  'h-9 w-9 rounded-full border-2 border-surface',
                  i === variantIdx
                    ? 'shadow-[0_0_0_2px_rgb(var(--accent))]'
                    : 'shadow-[0_0_0_1px_rgb(var(--line))]',
                )}
              />
            ))}
          </div>
        </div>
      )}
      <KeyValues
        rows={[
          [t('system'), t(`profile.${product.profile}`)],
          [t('power'), `${variant.powerW} W`],
          [t('coverage'), `${formatNumber(variant.lengthMm)} × ${product.coverWidthMm} mm`],
          [t('weight'), `${formatNumber(variant.weightKg, 1)} kg`],
          [t('efficiency'), `${formatNumber(variant.efficiencyPct, 1)}%`],
          [t('colour'), variant.code],
          [t('cells'), ROOFIT_SPECS.cells],
          [t('minPitch'), formatAngle(ROOFIT_SPECS.minPitchDeg)],
          [t('fire'), ROOFIT_SPECS.fireRating],
          [t('powerWarranty'), t('years', { n: ROOFIT_SPECS.powerWarrantyYears })],
          [t('productWarranty'), t('years', { n: ROOFIT_SPECS.productWarrantyYears })],
        ]}
      />
      {variant.also && (
        <Note>
          {t('also', {
            power: variant.also.powerW,
            length: formatNumber(variant.also.lengthMm),
            width: product.coverWidthMm,
            weight: formatNumber(variant.also.weightKg, 1),
          })}
        </Note>
      )}
      <p className="text-sm">
        {product.dataSheets.map((d) => (
          <a
            key={d.url}
            href={d.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mr-3 text-accent-strong underline underline-offset-2"
          >
            {t(d.key)}
          </a>
        ))}
        <a
          href={MANUFACTURERS.roofit.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent-strong underline underline-offset-2"
        >
          roofit.solar
        </a>
      </p>
      {q.unfitM2 > 0 && q.fitM2 > 0 && (
        <p className="rounded-xl bg-warning/10 px-3 py-2 text-sm text-warning">
          {t('tooFlat', { area: formatArea(q.unfitM2), pitch: product.minPitchDeg })}
        </p>
      )}
      {q.fitM2 === 0 && (
        <p className="rounded-xl bg-warning/10 px-3 py-2 text-sm text-warning">{t('noFit')}</p>
      )}
      <div className="grid gap-2 rounded-2xl bg-soft p-4 text-sm">
        <Line label={t('modules')} value={`≈ ${formatCount(q.modules)} × ${variant.powerW} W`} />
        <Line label={t('peakPower')} value={`≈ ${formatKwp(q.kwp)}`} />
        <Line
          label={t('yearly')}
          value={q.kwh == null ? '—' : `≈ ${formatKwh(Math.round(q.kwh / 100) * 100)}`}
        />
        <Line label={t('sheets')} value={`≈ ${formatArea(q.sheetsM2)}`} />
        <div className="flex items-baseline justify-between gap-3 border-t border-line pt-2">
          <span>{t('price')}</span>
          <strong className="font-display text-xl">X</strong>
        </div>
        <Note className="text-xs">{t('estimateNote')}</Note>
      </div>
    </>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span>{label}</span>
      <span className="tabular font-semibold">{value}</span>
    </div>
  );
}

// ---------------- gutters ----------------

export interface GutterSettings {
  type: 'half' | 'box';
  material: 'steel' | 'alu' | 'zinc' | 'copper' | 'pvc';
  size: '125' | '150';
  colour: 'black' | 'graphite' | 'brown' | 'brickRed' | 'white' | 'matchRoof';
}

export const GUTTER_COLOURS: Record<Exclude<GutterSettings['colour'], 'matchRoof'>, string> = {
  black: '#1c1d1f',
  graphite: '#3c4043',
  brown: '#4e3a2c',
  brickRed: '#7b3528',
  white: '#efefea',
};

export function GutterPanel({
  g,
  settings,
  overrides,
  picking,
  onPicking,
  onAll,
  onSettings,
  onOverrides,
}: {
  g: GutterResult;
  settings: GutterSettings;
  overrides: GutterOverrides;
  picking: boolean;
  onPicking: (on: boolean) => void;
  onAll: () => void;
  onSettings: (s: GutterSettings) => void;
  onOverrides: (o: GutterOverrides) => void;
}) {
  const t = useTranslations('customer.planner.gutter');
  const select = <K extends keyof GutterSettings>(
    key: K,
    label: string,
    options: readonly GutterSettings[K][],
  ) => (
    <label className="grid gap-1 text-xs font-semibold text-ink-muted">
      {label}
      <select
        className={SELECT}
        value={settings[key]}
        onChange={(e) => onSettings({ ...settings, [key]: e.target.value as GutterSettings[K] })}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {t(`${key}s.${o}` as 'types.half')}
          </option>
        ))}
      </select>
    </label>
  );
  const setQty = (part: GutterPart, v: number | null) =>
    onOverrides({ ...overrides, qty: { ...overrides.qty, [part]: v } });
  const setPrice = (part: GutterPart, v: number | null) =>
    onOverrides({ ...overrides, price: { ...overrides.price, [part]: v } });
  return (
    <>
      <Note>{t('note')}</Note>
      <div className="flex flex-wrap items-center gap-3">
        <ActionButton onClick={() => onPicking(!picking)} aria-pressed={picking}>
          {picking ? t('pickDone') : t('pick')}
        </ActionButton>
        <button
          type="button"
          onClick={onAll}
          className="text-sm font-semibold text-accent-strong underline underline-offset-2"
        >
          {t('all')}
        </button>
      </div>
      <Note>
        {t('info', {
          selected: g.selected,
          eaves: g.eaveIds.length,
          length: formatLength(g.lengthM),
          runs: g.runs,
          downpipes: g.downpipes,
        })}
      </Note>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
        {select('type', t('type'), ['half', 'box'])}
        {select('material', t('material'), ['steel', 'alu', 'zinc', 'copper', 'pvc'])}
        {select('size', t('size'), ['125', '150'])}
        {select('colour', t('colour'), ['black', 'graphite', 'brown', 'brickRed', 'white', 'matchRoof'])}
        <label className="grid gap-1 text-xs font-semibold text-ink-muted">
          {t('downpipes')}
          <NumberInput
            label={t('downpipes')}
            value={overrides.downpipes}
            placeholder={String(g.autoDownpipes)}
            onChange={(v) =>
              onOverrides({ ...overrides, downpipes: v == null ? null : Math.max(0, Math.round(v)) })
            }
            className="text-left"
          />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-ink-muted">
          {t('pipeLength')}
          <NumberInput
            label={t('pipeLength')}
            value={overrides.pipeLengthM}
            placeholder={formatNumber(g.autoPipeLengthM, 1)}
            onChange={(v) => onOverrides({ ...overrides, pipeLengthM: v == null ? null : Math.max(0, v) })}
            className="text-left"
          />
        </label>
        <div className="grid gap-1 text-xs font-semibold text-ink-muted">
          {t('diameter')}
          <span className="flex h-9 items-center text-sm text-ink">
            {settings.size === '150' ? 100 : 90} mm
          </span>
        </div>
        <label className="grid gap-1 text-xs font-semibold text-ink-muted">
          {t('placement')}
          <select
            className={SELECT}
            value={overrides.placement}
            onChange={(e) => onOverrides({ ...overrides, placement: e.target.value as 'ends' | 'even' })}
          >
            <option value="ends">{t('placements.ends')}</option>
            <option value="even">{t('placements.even')}</option>
          </select>
        </label>
      </div>
      <div role="table" aria-label={t('components')} className="grid gap-1">
        <div
          role="row"
          className="grid grid-cols-[minmax(0,1fr)_58px_70px_76px] gap-1.5 text-[0.7rem] font-bold uppercase tracking-[0.06em] text-ink-muted"
        >
          <span role="columnheader">{t('component')}</span>
          <span role="columnheader">{t('qty')}</span>
          <span role="columnheader">{t('unitPrice')}</span>
          <span role="columnheader" className="text-right">
            {t('total')}
          </span>
        </div>
        {g.rows.map((r) => (
          <div
            role="row"
            key={r.part}
            className="grid grid-cols-[minmax(0,1fr)_58px_70px_76px] items-center gap-1.5 text-[0.86rem]"
          >
            <span role="cell">
              {t(`parts.${r.part}`)}{' '}
              <small className="text-ink-muted">{t(`units.${GUTTER_UNITS[r.part]}`)}</small>
            </span>
            <span role="cell">
              <NumberInput
                label={t('qtyLabel', { part: t(`parts.${r.part}`) })}
                value={overrides.qty[r.part] ?? null}
                placeholder={formatNumber(r.auto, GUTTER_UNITS[r.part] === 'm' ? 1 : 0)}
                onChange={(v) => setQty(r.part, v)}
              />
            </span>
            <span role="cell">
              <PriceInput
                label={t('priceLabel', { part: t(`parts.${r.part}`) })}
                value={overrides.price[r.part] ?? null}
                onChange={(v) => setPrice(r.part, v)}
              />
            </span>
            <span role="cell" className="tabular text-right font-semibold">
              {eur(r.total)}
            </span>
          </div>
        ))}
      </div>
      <div className="flex items-baseline justify-between gap-3 border-t border-line pt-2">
        <span className="text-sm">{t('materialsTotal')}</span>
        <strong className="tabular font-display text-lg">{eur(g.total)}</strong>
      </div>
      <Note className="text-xs">{t('priceNote')}</Note>
    </>
  );
}

// ---------------- installation ----------------

export function InstallPanel({
  i,
  r,
  areaM2,
  roofM2,
  g,
  perimeterM,
  storeys,
  kwp,
  solar,
  onChange,
}: {
  i: InstallInput;
  r: InstallResult;
  areaM2: number;
  roofM2: number;
  g: GutterResult;
  perimeterM: number;
  storeys: number;
  kwp: number;
  solar: boolean;
  onChange: (i: InstallInput) => void;
}) {
  const t = useTranslations('customer.planner.install');
  const set = <K extends keyof InstallInput>(k: K, v: InstallInput[K]) => onChange({ ...i, [k]: v });
  const row = (label: ReactNode, field: ReactNode, value: ReactNode = null) => (
    <div className="grid grid-cols-[minmax(0,1fr)_104px_80px] items-center gap-2 text-[0.9rem]">
      <span>{label}</span>
      {field}
      <span className="tabular text-right font-semibold">{value}</span>
    </div>
  );
  const price = (k: keyof InstallInput, unit: string, placeholder = 'X') => (
    <span className="flex items-center gap-1 text-xs text-ink-muted">
      <PriceInput
        label={t(`fields.${k as 'rateM2'}`)}
        value={i[k] as number | null}
        onChange={(v) => set(k, v as never)}
        placeholder={placeholder}
      />
      {unit}
    </span>
  );
  const group = (title: string, children: ReactNode) => (
    <div className="grid gap-2 border-b border-line pb-3 last:border-0">
      <h3 className="text-xs font-bold uppercase tracking-[0.06em] text-ink-muted">{title}</h3>
      {children}
    </div>
  );
  return (
    <>
      {group(
        t('roofing'),
        <>
          {row(
            <>
              {t('labourPriced')}
              <small className="block text-xs text-ink-muted">
                {t('roofArea', { area: formatArea(areaM2) })}
              </small>
            </>,
            <select
              className={SELECT}
              value={i.mode}
              onChange={(e) => set('mode', e.target.value as 'm2' | 'hour')}
            >
              <option value="m2">{t('perM2')}</option>
              <option value="hour">{t('perHour')}</option>
            </select>,
          )}
          {i.mode === 'm2' ? (
            row(t('rate'), price('rateM2', '€/m²'), eur(r.roofing))
          ) : (
            <>
              {row(t('rate'), price('rateHour', '€/h'))}
              {row(
                t('hours'),
                <span className="flex items-center gap-1 text-xs text-ink-muted">
                  <NumberInput
                    label={t('fields.hours')}
                    value={i.hours}
                    placeholder={String(r.autoHours)}
                    onChange={(v) => set('hours', v)}
                  />
                  h
                </span>,
                eur(r.roofing),
              )}
            </>
          )}
          {row(
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={i.removeOld}
                onChange={(e) => set('removeOld', e.target.checked)}
                className="h-[18px] w-[18px] accent-accent"
              />
              {t('remove')}
              <small className="text-xs text-ink-muted">{formatArea(roofM2)}</small>
            </label>,
            price('removePerM2', '€/m²'),
            i.removeOld ? eur(r.removal) : '–',
          )}
        </>,
      )}
      {group(
        t('gutters'),
        <>
          {row(
            <>
              {t('gutterInstall')}
              <small className="block text-xs text-ink-muted">{formatLength(g.lengthM)}</small>
            </>,
            price('gutterPerM', '€/m'),
            eur(r.gutterLine),
          )}
          {row(
            <>
              {t('downpipeInstall')}
              <small className="block text-xs text-ink-muted">{t('pieces', { count: g.downpipes })}</small>
            </>,
            price('downpipeEach', t('perPiece')),
            eur(r.pipeLine),
          )}
          {row(t('fixed'), price('gutterFixed', '€', t('optional')))}
        </>,
      )}
      {group(
        t('site'),
        <>
          {row(
            <>
              {t('scaffolding')}
              <small className="block text-xs text-ink-muted">
                {t('eavesStoreys', { length: formatNumber(perimeterM), storeys })}
              </small>
            </>,
            price('scaffolding', '€'),
          )}
          {row(t('lifting'), price('lifting', '€', t('optional')))}
          {row(t('transport'), price('transport', '€'))}
          {row(
            <input
              aria-label={t('additionalDescription')}
              placeholder={t('additional')}
              value={i.customText}
              onChange={(e) => set('customText', e.target.value)}
              className="h-9 w-full rounded-[10px] border border-line bg-surface px-2 text-sm focus:border-accent focus:outline-none"
            />,
            price('custom', '€', t('optional')),
          )}
        </>,
      )}
      {solar &&
        group(
          t('solar'),
          <>
            {row(
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={i.solarOn}
                  onChange={(e) => set('solarOn', e.target.checked)}
                  className="h-[18px] w-[18px] accent-accent"
                />
                {t('solarInstall')}
                <small className="text-xs text-ink-muted">≈ {formatKwp(kwp)}</small>
              </label>,
              price('solarPerKwp', '€/kWp'),
              i.solarOn ? eur(r.solar) : '–',
            )}
            {row(
              <>
                {t('electrical')}
                <small className="block text-xs text-ink-muted">{t('electricalHint')}</small>
              </>,
              price('electrical', '€'),
            )}
          </>,
        )}
      <div className="flex items-baseline justify-between gap-3 border-t border-line pt-2">
        <span className="text-sm">{t('total')}</span>
        <strong className="tabular font-display text-lg">
          {eur(r.labour == null || r.extra == null ? null : r.labour + r.extra)}
        </strong>
      </div>
      <Note className="text-xs">{t('note')}</Note>
    </>
  );
}

// ---------------- accessibility (site access) ----------------

export interface AccessInput {
  vehicle: 'good' | 'limited' | 'none';
  crane: boolean;
  notes: string;
}

export function AccessPanel({
  m,
  storeys,
  perimeterM,
  a,
  onChange,
}: {
  m: RoofMeasurement;
  storeys: number;
  perimeterM: number;
  a: AccessInput;
  onChange: (a: AccessInput) => void;
}) {
  const t = useTranslations('customer.planner.access');
  const steepest = Math.max(...m.facets.map((f) => f.pitchDeg));
  return (
    <>
      <KeyValues
        rows={[
          [t('lowestEave'), formatLength(m.building.eaveHeightM)],
          [t('ridge'), formatLength(m.building.ridgeHeightM)],
          [t('steepest'), formatAngle(steepest)],
          [t('storeys'), `≈ ${storeys}`],
          [t('scaffoldLength'), formatLength(perimeterM)],
        ]}
      />
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-xs font-semibold text-ink-muted">
          {t('vehicle')}
          <select
            className={SELECT}
            value={a.vehicle}
            onChange={(e) => onChange({ ...a, vehicle: e.target.value as AccessInput['vehicle'] })}
          >
            {(['good', 'limited', 'none'] as const).map((v) => (
              <option key={v} value={v}>
                {t(`vehicles.${v}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-end gap-2 pb-2 text-sm">
          <input
            type="checkbox"
            checked={a.crane}
            onChange={(e) => onChange({ ...a, crane: e.target.checked })}
            className="h-[18px] w-[18px] accent-accent"
          />
          {t('crane')}
        </label>
      </div>
      <label className="grid gap-1 text-xs font-semibold text-ink-muted">
        {t('notes')}
        <textarea
          value={a.notes}
          onChange={(e) => onChange({ ...a, notes: e.target.value })}
          placeholder={t('notesPlaceholder')}
          className="min-h-[70px] rounded-[10px] border border-line bg-surface p-2 text-sm text-ink focus:border-accent focus:outline-none"
        />
      </label>
      <Note className="text-xs">{t('note')}</Note>
    </>
  );
}

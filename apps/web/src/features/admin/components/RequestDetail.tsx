'use client';

// Request detail (FE-6.1): header (address, customer, statuses, source + quality), status banners and the
// tabs Kaart · 3D · Mõõdud (· Paigutus FE-7 · Aruanne FE-8.2). One facet selection is shared by all tabs.
import type { MeasurementStatus, RoofRefinement, RoofRequestDetail, SalesStatus } from '@roofit/contracts';
import { useFormatter, useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/Table';
import { Tabs } from '@/components/ui/Tabs';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatAngle, formatArea, formatCount, formatKwh, formatKwp, formatLength } from '@/lib/format';
import { useRecomputeLayout } from '../api/layout';
import { useRefinements, type RefinementTarget } from '../api/refinements';
import { useRemeasure, useRequestFacade, useRoofRequest } from '../api/request-detail';
import { SETBACK_KEYS } from '../layout-form';
import type { LayoutRecompute, RoofSource } from '../roof-source';
import { AiRefinementTab } from './AiRefinementTab';
import { ObliqueTab } from './ObliqueTab';
import { EDGE_ORDER, hasVertexHeights, type Vec3 } from '@/components/roof/plan-geometry';
import { EdgeLegend } from './EdgeLegend';
import { LayoutTab } from './LayoutTab';
import { MeasurementTables } from './MeasurementTables';
import { MeasurePanel, type MeasureSurface } from './MeasurePanel';
import type { Measure3D, Roof3DLayers } from '@/components/roof/Roof3D';
import type { FacadeAppearance } from '@/features/customer/facade';
import { DEFAULT_LAYERS, RoofMap, type RoofMapLayers } from './RoofMap';

const VIEW_HEIGHT = 'h-[60vh] min-h-[360px] lg:h-[600px]';
/** The 3D view is the main tool on its tab: about 70% of the width and most of the screen height. */
const VIEW3D_HEIGHT = 'h-[65vh] min-h-[380px] lg:h-[82vh] lg:min-h-[640px]';

const Roof3D = dynamic(() => import('@/components/roof/Roof3D'), {
  ssr: false,
  loading: () => (
    <div className={cn(VIEW3D_HEIGHT, 'flex items-center justify-center')}>
      <Spinner />
    </div>
  ),
});

const MEASUREMENT_TONE: Record<MeasurementStatus, BadgeTone> = {
  queued: 'neutral',
  measuring: 'info',
  measured: 'success',
  needs_manual_review: 'warning',
  failed: 'danger',
};
const SALES_TONE: Record<SalesStatus, BadgeTone> = {
  new: 'accent',
  in_progress: 'info',
  quoted: 'neutral',
  closed: 'neutral',
};
const QUALITY_TONE = { high: 'success', medium: 'warning', low: 'danger' } as const;

type Tab = 'map' | 'view3d' | 'measurements' | 'layout' | 'ai' | 'oblique' | 'report';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="font-mono text-xs tracking-label text-ink-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function Banner({
  tone,
  title,
  children,
}: {
  tone: 'info' | 'warning' | 'danger';
  title: ReactNode;
  children?: ReactNode;
}) {
  const border = {
    info: 'border-info bg-info/5',
    warning: 'border-warning bg-warning/5',
    danger: 'border-danger bg-danger/5',
  }[tone];
  const text = { info: 'text-info', warning: 'text-warning', danger: 'text-danger' }[tone];
  return (
    <div role="status" className={cn('flex flex-col gap-1 border-l-2 px-5 py-4', border)}>
      <p className={cn('flex items-center gap-2 font-medium', text)}>{title}</p>
      {children && <p>{children}</p>}
    </div>
  );
}

function Header({ r }: { r: RoofRequestDetail }) {
  const t = useTranslations('admin.detail');
  const tb = useTranslations('builder');
  const tc = useTranslations('common');
  const format = useFormatter();
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' });
  const comma = r.address.label.indexOf(',');
  const street = comma < 0 ? r.address.label : r.address.label.slice(0, comma);
  const place = comma < 0 ? '' : r.address.label.slice(comma + 1).trim();
  const m = r.measurement;

  return (
    <header className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-5xl italic leading-none sm:text-6xl">{street}</h1>
          {place && <p className="text-lg text-ink-muted">{place}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {m && (
            <Link
              href={`/admin/paringud/${r.id}/ehitaja`}
              className="rounded-full border border-line px-3 py-1.5 text-sm hover:border-ink"
            >
              {tb('open')}
            </Link>
          )}
          <RemeasureButton
            requestId={r.id}
            running={r.measurementStatus === 'queued' || r.measurementStatus === 'measuring'}
          />
          <Badge tone={MEASUREMENT_TONE[r.measurementStatus]}>
            {t('measurementStatus')}: {tc(`measurementStatus.${r.measurementStatus}`)}
          </Badge>
          <Badge tone={SALES_TONE[r.salesStatus]}>
            {t('salesStatus')}: {tc(`salesStatus.${r.salesStatus}`)}
          </Badge>
        </div>
      </div>
      <dl className="grid gap-x-8 gap-y-4 border-y border-line py-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t('contact')}>
          <span className="font-medium">{r.contact.name}</span>
          <br />
          <a
            href={`mailto:${r.contact.email}`}
            className="underline underline-offset-4 hover:text-accent-strong"
          >
            {r.contact.email}
          </a>
          {r.contact.phone && (
            <>
              <br />
              <a href={`tel:${r.contact.phone}`} className="tabular">
                {r.contact.phone}
              </a>
            </>
          )}
        </Field>
        <Field label={t('created')}>{date(r.createdAt)}</Field>
        <Field label={t('source')}>
          {m ? (
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm">{m.source.provider}</span>
              <Badge tone={QUALITY_TONE[m.source.quality]}>{t(`quality.${m.source.quality}`)}</Badge>
            </span>
          ) : (
            '—'
          )}
          {m && (
            <span className="mt-1 block text-sm text-ink-muted">
              {t('measuredAt')} {date(m.measuredAt)}
            </span>
          )}
        </Field>
        <Field label={t('building')}>
          <span className="font-mono text-sm">{r.buildingId ?? t('buildingNone')}</span>
        </Field>
        {r.notes && (
          <div className="sm:col-span-2 lg:col-span-4">
            <Field label={t('notes')}>{r.notes}</Field>
          </div>
        )}
      </dl>
    </header>
  );
}

function MapTab({
  r,
  selected,
  onSelect,
}: {
  r: RoofSource;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations('admin.map');
  const tt = useTranslations('admin.tables');
  const t3 = useTranslations('admin.view3d');
  const tc = useTranslations('common');
  const [layers, setLayers] = useState<RoofMapLayers>(DEFAULT_LAYERS);
  const toggle = (k: keyof RoofMapLayers) => setLayers((l) => ({ ...l, [k]: !l[k] }));
  const m = r.measurement;
  const facet = m.facets.find((f) => f.id === selected);
  const perFacet = r.layout?.perFacet.find((p) => p.facetId === selected);
  const lengths = Object.fromEntries(EDGE_ORDER.map((e) => [e, formatLength(m.totals.edgeLengthsM[e])]));

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <RoofMap
        measurement={m}
        layout={r.layout}
        selectedFacetId={selected}
        onSelectFacet={onSelect}
        layers={layers}
        className={cn(VIEW_HEIGHT, 'rounded-panel border border-line bg-surface p-4')}
      />
      <div className="flex flex-col gap-6">
        <Card title={t('layers')}>
          <div className="flex flex-col gap-3">
            <Checkbox label={t('facetLabels')} checked={layers.labels} onChange={() => toggle('labels')} />
            <Checkbox label={t('edges')} checked={layers.edges} onChange={() => toggle('edges')} />
            <Checkbox
              label={t('obstacles')}
              checked={layers.obstacles}
              onChange={() => toggle('obstacles')}
            />
            {r.layout && (
              <Checkbox label={t('panels')} checked={layers.panels} onChange={() => toggle('panels')} />
            )}
          </div>
        </Card>
        <EdgeLegend title={t('legend')} lengths={lengths} />
        {facet ? (
          <div className="flex flex-col gap-3 border-t border-line pt-4" data-testid="selected-facet">
            <h3 className="font-mono text-xs tracking-label text-ink-muted">
              {t('selectedTitle')} · <span className="text-ink">{facet.id}</span>
            </h3>
            <dl className="grid grid-cols-2 gap-3">
              <Field label={tt('pitch')}>{formatAngle(facet.pitchDeg)}</Field>
              <Field label={tt('orientation')}>
                {facet.orientation === 'FLAT' ? '—' : tc(`orientation.${facet.orientation}`)}
              </Field>
              <Field label={tt('areaSloped')}>{formatArea(facet.areaSlopedM2)}</Field>
              <Field label={tt('areaPlan')}>{formatArea(facet.areaPlanM2)}</Field>
              {perFacet && (
                <Field label={t('panels')}>
                  {perFacet.included
                    ? `${t3('panelCount', { count: perFacet.panelCount })} · ${formatKwp(perFacet.kwp)}`
                    : tc(`excludedReason.${perFacet.excludedReason ?? 'EXCLUDED_BY_USER'}`)}
                </Field>
              )}
            </dl>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">{t('selectHint')}</p>
        )}
      </div>
    </div>
  );
}

function View3DTab({
  r,
  selected,
  onSelect,
  measures,
  setMeasures,
  facetTints,
  appearance,
}: {
  r: RoofSource;
  selected: string | null;
  onSelect: (id: string) => void;
  measures: readonly Measure3D[];
  setMeasures: (update: (ms: Measure3D[]) => Measure3D[]) => void;
  /** CC-9: facet colours for the AI review's remarks. */
  facetTints?: Readonly<Record<string, number>>;
  /** Photo reading: wall and roof colour, openings, a porch. Absent on the building step. */
  appearance?: FacadeAppearance | null;
}) {
  const t = useTranslations('admin.view3d');
  const tt = useTranslations('admin.tables');
  const tc = useTranslations('common');
  const [layers, setLayers] = useState<Roof3DLayers>({ walls: true, panels: true, edges: true });
  const toggle = (k: keyof Roof3DLayers) => setLayers((l) => ({ ...l, [k]: !l[k] }));
  const [measuring, setMeasuring] = useState(false);
  const [surface, setSurface] = useState<MeasureSurface>('roof');
  const chooseSurface = (s: MeasureSurface) => {
    setSurface(s);
    // a facade is measured on the walls
    if (s === 'facade') setLayers((l) => ({ ...l, walls: true }));
  };
  const addMeasure = useCallback(
    (a: Vec3, b: Vec3) => setMeasures((ms) => [...ms, { id: `${Date.now()}-${ms.length}`, a, b }]),
    [setMeasures],
  );
  const m = r.measurement;
  const perFacet = new Map(r.layout?.perFacet.map((p) => [p.facetId, p]) ?? []);

  if (!hasVertexHeights(m)) return <EmptyState title={t('noHeights')} />;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]">
      <div className="flex flex-col gap-3">
        {r.layout && (
          <div className="flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs text-ink-muted">
            <span>{formatArea(m.totals.areaSlopedM2)}</span>
            <span>{t('panelCount', { count: r.layout.totals.panelCount })}</span>
            <span>{formatKwp(r.layout.totals.kwp)}</span>
            <span>{formatKwh(r.layout.totals.annualKwh)}/a</span>
          </div>
        )}
        <Roof3D
          measurement={m}
          layout={r.layout}
          selectedFacetId={selected}
          onSelectFacet={onSelect}
          layers={layers}
          measureMode={measuring}
          measureSurface={surface}
          measurements={measures}
          onMeasure={addMeasure}
          facetTints={facetTints}
          appearance={appearance}
          className={cn(VIEW3D_HEIGHT, 'overflow-hidden rounded-panel border border-line bg-surface')}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-6 self-start">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-1">
          <Card title={t('layers')}>
            <div className="flex flex-col gap-3">
              <Checkbox label={t('walls')} checked={layers.walls} onChange={() => toggle('walls')} />
              <Checkbox label={t('edges')} checked={layers.edges} onChange={() => toggle('edges')} />
              {r.layout && (
                <Checkbox label={t('panels')} checked={layers.panels} onChange={() => toggle('panels')} />
              )}
              <p className="pt-2 text-sm text-ink-muted">{t('hint')}</p>
            </div>
          </Card>
          <MeasurePanel
            active={measuring}
            onToggle={() => setMeasuring((v) => !v)}
            surface={surface}
            onSurface={chooseSurface}
            measures={measures}
            onRemove={(id) => setMeasures((ms) => ms.filter((x) => x.id !== id))}
            onClear={() => setMeasures(() => [])}
          />
        </div>
        <div className="overflow-x-auto">
          <Table>
            <THead>
              <TR>
                <TH>{tt('facet')}</TH>
                <TH>{tt('orientation')}</TH>
                <TH numeric>{tt('pitch')}</TH>
                <TH numeric>{tt('areaSloped')}</TH>
                {r.layout && <TH numeric>{t('panels')}</TH>}
              </TR>
            </THead>
            <TBody>
              {m.facets.map((f) => {
                const pf = perFacet.get(f.id);
                return (
                  <TR
                    key={f.id}
                    selected={f.id === selected}
                    onClick={() => onSelect(f.id)}
                    className="cursor-pointer hover:bg-ink/5"
                  >
                    <TD className="font-mono">{f.id}</TD>
                    <TD>{f.orientation === 'FLAT' ? '—' : tc(`orientation.${f.orientation}`)}</TD>
                    <TD numeric>{formatAngle(f.pitchDeg)}</TD>
                    <TD numeric>{formatArea(f.areaSlopedM2)}</TD>
                    {r.layout && (
                      <TD numeric>
                        {pf?.included ? (
                          formatCount(pf.panelCount)
                        ) : (
                          <span className="text-ink-muted">
                            {tc(`excludedReason.${pf?.excludedReason ?? 'EXCLUDED_BY_USER'}`)}
                          </span>
                        )}
                      </TD>
                    )}
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </div>
      </div>
    </div>
  );
}

export function RequestDetail({ requestId }: { requestId: string }) {
  const t = useTranslations('admin.detail');
  const tc = useTranslations('common');
  const query = useRoofRequest(requestId);
  const recompute = useRecomputeLayout(requestId);

  if (query.isPending) {
    return (
      <div className="flex flex-1 items-center justify-center py-24">
        <Spinner label={tc('states.loading')} />
      </div>
    );
  }
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return <EmptyState title={t('notFound')} className="mt-10" />;
    }
    return (
      <ErrorState
        className="mt-10"
        title={t('loadError')}
        action={
          <Button size="sm" variant="secondary" onClick={() => void query.refetch()}>
            {tc('actions.retry')}
          </Button>
        }
      />
    );
  }

  const r = query.data;
  const m = r.measurement;
  const running = r.measurementStatus === 'queued' || r.measurementStatus === 'measuring';
  const errorText = r.measurementError
    ? `${t(`errorCode.${r.measurementError.code}`)} — ${r.measurementError.message}`
    : undefined;
  return (
    <div className="flex flex-col gap-8 pt-4" data-testid="request-detail">
      <Header r={r} />

      {running && (
        <Banner
          tone="info"
          title={
            <>
              <Spinner /> {t('measuringTitle')}
            </>
          }
        >
          {t('measuringText')}
        </Banner>
      )}
      {r.measurementStatus === 'needs_manual_review' && (
        <Banner tone="warning" title={t('manualTitle')}>
          {errorText}
        </Banner>
      )}
      {r.measurementStatus === 'failed' && (
        <Banner tone="danger" title={t('failedTitle')}>
          {errorText}
        </Banner>
      )}

      <RoofExplorer
        source={m ? { measurement: m, layout: r.layout } : null}
        recompute={recompute}
        aiTarget={{ kind: 'request', id: r.id }}
        showReport
      />
    </div>
  );
}

/**
 * The roof tabs Kaart · 3D · Mõõdud · Paigutus (· AI · Aruanne). Used by the admin detail and, through
 * CC-5, by the customer's building step. One facet selection is shared by all tabs. The AI tab (AI-1)
 * shows the reviews of `aiTarget`: a stored request (admin) or a building (building step, CC-8).
 */
export function RoofExplorer({
  source,
  recompute,
  aiTarget,
  showReport = false,
  appearance = null,
  initialTab = 'map',
}: {
  source: RoofSource | null;
  recompute: LayoutRecompute;
  /** Whose AI reviews the "AI" tab shows (CC-6 request, CC-8 building); no tab without it. */
  aiTarget?: RefinementTarget;
  showReport?: boolean;
  /** Facade for a building that has no request yet. A saved request reading wins. */
  appearance?: FacadeAppearance | null;
  initialTab?: Tab;
}) {
  const t = useTranslations('admin.detail');
  const [tab, setTab] = useState<Tab>(initialTab);
  const [selected, setSelected] = useState<string | null>(null);
  // 3D measurements live here so they survive switching tabs.
  const [measures, setMeasures] = useState<Measure3D[]>([]);
  const select = (id: string) => setSelected((cur) => (cur === id ? null : id));
  // CC-9: the AI review's corrections go into the views: its obstacles on the map and in 3D, the
  // layout laid out around them. The "AI" tab itself keeps showing the original model.
  const facade = useRequestFacade(aiTarget?.kind === 'request' ? aiTarget.id : null);
  const drawnFacade = facade.data ?? appearance;
  const refinements = useRefinements(aiTarget);
  const reviews =
    aiTarget?.kind === 'request'
      ? refinements.data?.filter((review) => review.measurementId === source?.measurement.id)
      : refinements.data;
  const latest = reviews?.[0];
  const aiRunning = latest?.status === 'queued' || latest?.status === 'running';
  const ai = reviews?.find((r) => r.status === 'completed') ?? null;
  const [withAi, setWithAi] = useState(true);
  const aiLayout = matchingRefinedLayout(source?.layout ?? null, ai?.refinedLayout ?? null);
  const view = useMemo(
    () => (source && ai && withAi ? withCorrections(source, ai, aiLayout) : source),
    [source, ai, aiLayout, withAi],
  );
  // the AI's remarks as facet colours in 3D (shaded blue, not matching the photo orange-red)
  const notes = useMemo(() => (ai && withAi ? ai.facetFindings : []), [ai, withAi]);
  const facetTints = useMemo(
    () => Object.fromEntries(notes.map((n) => [n.facetId, NOTE_TINT[n.kind] ?? NOTE_TINT.other!])),
    [notes],
  );
  const ta = useTranslations('admin.ai');
  const recalculate: LayoutRecompute = {
    isPending: recompute.isPending,
    mutateAsync: async (params) => {
      const result = await recompute.mutateAsync(params);
      setWithAi(false);
      return result;
    },
  };
  const later = (label: string) => (
    <span className="flex items-baseline gap-2">
      {label}
      <span className="font-mono text-[10px] tracking-label text-ink-muted">{t('comingLater')}</span>
    </span>
  );

  return (
    <div className="flex flex-col gap-8">
      {source && (ai || aiRunning) && (
        <div
          className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-panel border border-line bg-surface px-4 py-3"
          data-testid="ai-corrections"
        >
          {ai ? (
            <Checkbox label={t('aiToggle')} checked={withAi} onChange={() => setWithAi((v) => !v)} />
          ) : (
            <Spinner />
          )}
          <div className="text-sm text-ink-muted">
            <p>{ai ? t('aiToggleHint', { count: ai.obstacles.length }) : t('aiToggleRunning')}</p>
            {ai && withAi && (
              <p>
                {aiLayout
                  ? t('aiLayoutPreview', {
                      panels: aiLayout.totals.panelCount,
                      kwp: formatKwp(aiLayout.totals.kwp),
                    })
                  : ai.refinedLayout && t('aiLayoutOutdated')}
              </p>
            )}
          </div>
          {notes.length > 0 && (
            <div className="flex w-full flex-col gap-2 border-t border-line pt-3" data-testid="ai-notes">
              <p className="font-mono text-xs tracking-label text-ink-muted">
                {t('aiNotes')} · <span className="normal-case">{t('aiNotesLegend')}</span>
              </p>
              <ul className="flex flex-col gap-1.5">
                {notes.map((n, i) => (
                  <li key={`${n.facetId}-${i}`}>
                    <button
                      type="button"
                      onClick={() => select(n.facetId)}
                      className="flex w-full items-start gap-3 text-left text-sm hover:text-ink"
                    >
                      <span
                        aria-hidden
                        className="mt-1 inline-block h-3 w-3 shrink-0 rounded-sm"
                        style={{
                          background: `#${(NOTE_TINT[n.kind] ?? NOTE_TINT.other!).toString(16).padStart(6, '0')}`,
                        }}
                      />
                      <span className="font-mono">{n.facetId}</span>
                      <span className="text-ink-muted">{ta(`findingKind.${n.kind}`)}</span>
                      <span>{n.evidence}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      <Tabs
        label={t('tabsLabel')}
        value={tab}
        onChange={setTab}
        items={[
          { value: 'map', label: t('tabs.map'), disabled: !source },
          { value: 'view3d', label: t('tabs.view3d'), disabled: !source },
          { value: 'measurements', label: t('tabs.measurements'), disabled: !source },
          { value: 'layout', label: t('tabs.layout'), disabled: !source },
          ...(aiTarget ? [{ value: 'ai' as const, label: t('tabs.ai'), disabled: !source }] : []),
          // A4: oblique aerial photos are kept with a request (staff only), not on the building step
          ...(aiTarget?.kind === 'request'
            ? [{ value: 'oblique' as const, label: t('tabs.oblique'), disabled: !source }]
            : []),
          ...(showReport
            ? [{ value: 'report' as const, label: later(t('tabs.report')), disabled: true }]
            : []),
        ]}
      />

      <section role="tabpanel" aria-label={t(`tabs.${tab}`)}>
        {!view ? (
          <EmptyState title={t('noMeasurement')} />
        ) : tab === 'map' ? (
          <MapTab r={view} selected={selected} onSelect={select} />
        ) : tab === 'view3d' ? (
          <View3DTab
            r={view}
            selected={selected}
            onSelect={select}
            measures={measures}
            setMeasures={setMeasures}
            facetTints={facetTints}
            appearance={drawnFacade}
          />
        ) : tab === 'layout' ? (
          <>
            {aiTarget?.kind === 'building' && (
              <p className="mb-4 text-sm text-ink-muted">{t('buildingLayoutPreview')}</p>
            )}
            <LayoutTab r={view} recompute={recalculate} selected={selected} onSelect={select} />
          </>
        ) : tab === 'ai' && aiTarget ? (
          <AiRefinementTab target={aiTarget} source={source ?? view} selected={selected} onSelect={select} />
        ) : tab === 'oblique' && aiTarget?.kind === 'request' ? (
          <ObliqueTab requestId={aiTarget.id} />
        ) : (
          <MeasurementTables
            measurement={view.measurement}
            selectedFacetId={selected}
            onSelectFacet={select}
          />
        )}
      </section>
    </div>
  );
}

/** An AI layout only applies to the product and placement settings used during the review. */
function matchingRefinedLayout(
  layout: RoofSource['layout'],
  refined: RoofSource['layout'],
): RoofSource['layout'] {
  if (!layout || !refined || layout.productId !== refined.productId) return null;
  const a = layout.params;
  const b = refined.params;
  if (a.mounting !== b.mounting || a.minFacetAreaM2 !== b.minFacetAreaM2) return null;
  if (SETBACK_KEYS.some((key) => a.setbacks[key] !== b.setbacks[key])) return null;
  const aIds = a.includeFacetIds;
  const bIds = b.includeFacetIds;
  if (aIds && bIds) {
    if (aIds.length !== bIds.length || aIds.some((id) => !bIds.includes(id))) return null;
  } else if (aIds || bIds) {
    return null;
  }
  return refined;
}

/** CC-9: overlay the AI's findings without changing the stored measurement. */
function withCorrections(source: RoofSource, ai: RoofRefinement, aiLayout: RoofSource['layout']): RoofSource {
  return {
    measurement: {
      ...source.measurement,
      obstacles: [
        ...source.measurement.obstacles,
        ...ai.obstacles.map((o) => ({
          id: o.id,
          type: o.type,
          polygon: o.polygon,
          facetId: o.facetId,
          heightM: o.heightM,
        })),
      ],
    },
    layout: aiLayout ?? source.layout,
  };
}

/** CC-9: facet colour per AI remark kind in 3D. */
const NOTE_TINT: Record<string, number> = {
  shaded: 0x4a6f93,
  shape_mismatch: 0xc0583a,
  not_visible: 0xc0583a,
  existing_panels: 0x2b3038,
  other: 0x9a8a4f,
};

/** Measure the roof again (new roof data or rules); the old measurements stay. */
function RemeasureButton({ requestId, running }: { requestId: string; running: boolean }) {
  const t = useTranslations('admin.detail');
  const toast = useToast();
  const remeasure = useRemeasure(requestId);
  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={running || remeasure.isPending}
      onClick={() =>
        remeasure.mutate(undefined, {
          onSuccess: () => toast(t('remeasureQueued'), 'success'),
          onError: () => toast(t('remeasureFailed'), 'error'),
        })
      }
    >
      {t('remeasure')}
    </Button>
  );
}

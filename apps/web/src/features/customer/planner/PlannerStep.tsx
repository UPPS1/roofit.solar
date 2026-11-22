'use client';

// Step 3: the 3D roof planner. The building's measured roof and default layout come from
// GET /v1/buildings/{id}/roof (no request, no contact details yet). The side panel: roof figures,
// measuring, orientation and solar potential, Roofit.Solar products, gutters, installation, site access
// and the quotation. Only "Request a quote" asks for contact details and creates the roof request; the
// planner's choices travel along in the request's notes.
import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import { useLocale, useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GutterDraw, Measure3D, Polygon3D, PointSurface } from '@/components/roof/Roof3D';
import type { Vec3 } from '@/components/roof/plan-geometry';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { useStartRefinement } from '@/features/admin/api/refinements';
import { ApiError } from '@/lib/api';
import { formatArea, formatKwp, formatLength } from '@/lib/format';
import { useBuildingRoof } from '../api/building-roof';
import { useKnownBuilding } from '../api/known-building';
import { statusPath } from '../api/roof-requests';
import { ContactForm } from '../components/ContactForm';
import { FLOW_PATHS } from '../components/FlowSteps';
import { CONTACT_PATH } from '../components/ContactStep';
import type { FacadeAppearance } from '../facade';
import { useRequireAddress } from '../use-require-address';
import { MANUFACTURERS, productById } from './catalog';
import {
  DEFAULT_VAT_PCT,
  eur,
  gutterCalc,
  INSTALL_DEFAULTS,
  installCalc,
  quoteCalc,
  quoteNotes,
  solarQuantities,
  type GutterOverrides,
  type InstallInput,
} from './calc';
import { Note, PriceInput, SideSection } from './parts';
import {
  AccessPanel,
  GUTTER_COLOURS,
  GutterPanel,
  InstallPanel,
  MeasurePanel,
  measureValue,
  ProductDetail,
  ProductList,
  RoofSummary,
  SolarPotential,
  type AccessInput,
  type AreaMethod,
  type GutterSettings,
  type MeasureMode,
  type MeasureRecord,
} from './sections';

const Roof3D = dynamic(() => import('@/components/roof/Roof3D'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <Spinner />
    </div>
  ),
});

/** Close a marked area when a click lands this close to its first point (metres). */
const CLOSE_M = 0.4;
const storageKey = (buildingId: string) => `housex.measure.${buildingId}`;

// State updaters must stay pure (StrictMode runs them twice), so the number comes from the list itself.
function nextId(rs: MeasureRecord[], prefix: string) {
  const n = rs.reduce((a, r) => Math.max(a, r.n), 0) + 1;
  return { id: `${prefix}${n}`, n };
}

export function PlannerStep() {
  const tc = useTranslations('common');
  const router = useRouter();
  const flow = useRequireAddress();
  const { buildingId, ready } = flow;

  // Building chosen on step 1; none (not on the map) means manual measuring via the contact form.
  useEffect(() => {
    if (!ready) return;
    if (buildingId === undefined) router.replace(FLOW_PATHS.address);
    else if (buildingId === null) router.replace(CONTACT_PATH);
  }, [ready, buildingId, router]);

  if (!ready || typeof buildingId !== 'string') {
    return (
      <div className="flex flex-1 items-center justify-center py-24">
        <Spinner label={tc('states.loading')} />
      </div>
    );
  }
  return <Planner buildingId={buildingId} />;
}

function Planner({ buildingId }: { buildingId: string }) {
  const t = useTranslations('customer.planner');
  const tc = useTranslations('common');
  const roof = useBuildingRoof(buildingId);
  // Walls, openings and porch for a building whose facade ships with the API (404 → none).
  const known = useKnownBuilding(buildingId);
  const { address, photos } = useRequireAddress();
  const photoIds = useMemo(() => (photos?.buildingId === buildingId ? photos.ids : []), [photos, buildingId]);

  // The AI review starts by itself once the roof is measured (CC-8), as on the old roof preview.
  const startAi = useStartRefinement({ kind: 'building', id: buildingId }, photoIds);
  const aiStarted = useRef(false);
  useEffect(() => {
    if (!roof.isSuccess || aiStarted.current) return;
    aiStarted.current = true;
    startAi.mutate(undefined, { onError: () => undefined });
  }, [roof.isSuccess, startAi]);

  if (roof.isPending || known.isPending) {
    return (
      <div className="flex flex-1 items-center justify-center py-24">
        <Spinner label={t('loading')} />
      </div>
    );
  }
  if (roof.isError) {
    const notFound = roof.error instanceof ApiError && roof.error.status === 404;
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-16">
        {notFound ? (
          <EmptyState title={t('noDataTitle')} description={t('noData')} />
        ) : (
          <ErrorState
            title={t('error')}
            action={
              <Button size="sm" variant="secondary" onClick={() => void roof.refetch()}>
                {tc('actions.retry')}
              </Button>
            }
          />
        )}
        <Link
          href={CONTACT_PATH}
          className="self-start font-semibold text-accent-strong underline underline-offset-4"
        >
          {t('contactInstead')}
        </Link>
      </div>
    );
  }
  if (!address) return null;
  return (
    <PlannerView
      buildingId={buildingId}
      measurement={roof.data.measurement}
      layout={roof.data.layout}
      addressLabel={address.label}
      photoIds={photoIds}
      appearance={known.data?.facade ?? null}
    />
  );
}

function PlannerView({
  buildingId,
  measurement: m,
  layout,
  addressLabel,
  photoIds,
  appearance,
}: {
  buildingId: string;
  measurement: RoofMeasurement;
  layout: PanelLayout | null;
  addressLabel: string;
  photoIds: string[];
  appearance: FacadeAppearance | null;
}) {
  const t = useTranslations('customer.planner');
  const locale = useLocale();
  const router = useRouter();
  const { address, submitted, setSubmitted } = useRequireAddress();
  const demo = m.source.provider !== 'lod2-ee';

  // ---------- product ----------
  const [productId, setProductId] = useState('nuclick');
  const [variantIdx, setVariantIdx] = useState(0);
  const [replaced, setReplaced] = useState<string | null>(null);
  const product = productById(productId);
  const variant = product.variants[variantIdx] ?? product.variants[0]!;
  const q = useMemo(() => solarQuantities(m, layout, product, variant), [m, layout, product, variant]);
  function chooseProduct(id: string) {
    if (id === productId) return;
    const next = productById(id);
    // one roofing system per roof: another system replaces the current one
    setReplaced(next.system !== product.system ? product.name : null);
    setProductId(id);
    setVariantIdx(0);
    setQuoteOpen(false);
  }

  // ---------- surfaces (orientation & solar potential) ----------
  const [solarFacet, setSolarFacet] = useState<string | null>(null);

  // ---------- measuring ----------
  const [measuring, setMeasuring] = useState(false);
  const [mode, setMode] = useState<MeasureMode>('distance');
  const [method, setMethod] = useState<AreaMethod>('surfaces');
  const [records, setRecords] = useState<MeasureRecord[]>(() => loadSaved(buildingId));
  const current = useMemo(() => [...records].reverse().find((r) => !r.saved) ?? null, [records]);
  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey(buildingId), JSON.stringify(records.filter((r) => r.saved)));
    } catch {
      // storage blocked: saved measurements last until the page is left
    }
  }, [records, buildingId]);
  const dropOpen = (list: MeasureRecord[]) =>
    list.filter(
      (r) => r.saved || r.kind === 'distance' || (r.kind === 'surfaces' ? r.facetIds.length > 0 : r.closed),
    );
  const onMeasure = useCallback((a: Vec3, b: Vec3) => {
    setRecords((rs) => [...rs, { ...nextId(rs, 'd'), kind: 'distance', a, b, saved: false }]);
  }, []);
  const onPoint = useCallback((p: Vec3, surface: PointSurface) => {
    setRecords((rs) => {
      const last = rs[rs.length - 1];
      if (last && last.kind === 'points' && !last.saved && !last.closed) {
        const first = last.points[0]!.p;
        const near = Math.hypot(p[0] - first[0], p[1] - first[1], p[2] - first[2]) < CLOSE_M;
        const next =
          last.points.length >= 3 && near
            ? { ...last, closed: true }
            : { ...last, points: [...last.points, { p, surface }] };
        return [...rs.slice(0, -1), next];
      }
      return [
        ...rs,
        { ...nextId(rs, 'p'), kind: 'points', points: [{ p, surface }], closed: false, saved: false },
      ];
    });
  }, []);
  const onFacetClick = useCallback(
    (facetId: string) => {
      if (measuring && mode === 'area' && method === 'surfaces') {
        setRecords((rs) => {
          const last = rs[rs.length - 1];
          if (last && last.kind === 'surfaces' && !last.saved) {
            const has = last.facetIds.includes(facetId);
            const facetIds = has ? last.facetIds.filter((x) => x !== facetId) : [...last.facetIds, facetId];
            return facetIds.length ? [...rs.slice(0, -1), { ...last, facetIds }] : rs.slice(0, -1);
          }
          return [...rs, { ...nextId(rs, 's'), kind: 'surfaces', facetIds: [facetId], saved: false }];
        });
      } else if (!measuring) {
        setSolarFacet((cur) => (cur === facetId ? null : facetId));
      }
    },
    [measuring, mode, method],
  );
  function undo() {
    setRecords((rs) => {
      const idx = rs.map((r) => !r.saved).lastIndexOf(true);
      if (idx < 0) return rs;
      const r = rs[idx]!;
      const rest = [...rs.slice(0, idx), ...rs.slice(idx + 1)];
      if (r.kind === 'surfaces' && r.facetIds.length > 1)
        return [...rest, { ...r, facetIds: r.facetIds.slice(0, -1) }];
      if (r.kind === 'points') {
        if (r.closed) return [...rest, { ...r, closed: false }];
        if (r.points.length > 1) return [...rest, { ...r, points: r.points.slice(0, -1) }];
      }
      return rest;
    });
  }
  const finishShape = () =>
    setRecords((rs) =>
      rs.map((r) =>
        r === current && r.kind === 'points' && r.points.length >= 3 ? { ...r, closed: true } : r,
      ),
    );
  const saveAll = () => setRecords((rs) => dropOpen(rs).map((r) => (r.saved ? r : { ...r, saved: true })));

  // ---------- gutters ----------
  const eaveIds = useMemo(() => m.edges.filter((e) => e.type === 'eave').map((e) => e.id), [m]);
  const [gutterEdges, setGutterEdges] = useState<Set<string>>(() => new Set(eaveIds));
  const [picking, setPicking] = useState(false);
  const [gSettings, setGSettings] = useState<GutterSettings>({
    type: 'half',
    material: 'steel',
    size: '125',
    colour: 'black',
  });
  const [gOver, setGOver] = useState<GutterOverrides>({
    downpipes: null,
    pipeLengthM: null,
    qty: {},
    price: {},
    placement: 'ends',
  });
  const g = useMemo(() => gutterCalc(m, gutterEdges, gOver), [m, gutterEdges, gOver]);
  const onPickEdge = useCallback((id: string) => {
    setGutterEdges((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  function setPickingMode(on: boolean) {
    setPicking(on);
    if (on) setMeasuring(false);
  }

  // ---------- installation, access, quotation ----------
  const [install, setInstall] = useState<InstallInput>(INSTALL_DEFAULTS);
  const perimeterM = useMemo(
    () => m.edges.filter((e) => e.type === 'eave').reduce((a, e) => a + e.lengthM, 0),
    [m],
  );
  const storeys = (m.building.eaveHeightM ?? 3) < 4.5 ? 1 : (m.building.eaveHeightM ?? 3) < 7.5 ? 2 : 3;
  const inst = useMemo(
    () =>
      installCalc(
        install,
        { fitM2: q.fitM2, roofM2: m.totals.areaSlopedM2, kwp: q.kwp, solar: product.category === 'solar' },
        g,
      ),
    [install, q, m, product, g],
  );
  const [access, setAccess] = useState<AccessInput>({ vehicle: 'good', crane: false, notes: '' });
  const [roofingMaterials, setRoofingMaterials] = useState<number | null>(null);
  const [adjustment, setAdjustment] = useState<number | null>(null);
  const [vatPct, setVatPct] = useState(DEFAULT_VAT_PCT);
  const quote = quoteCalc({ roofingMaterials, adjustment, vatPct }, g.total, inst);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quoteSecOpen, setQuoteSecOpen] = useState(true);
  const quoteRef = useRef<HTMLDivElement>(null);

  // ---------- 3D props ----------
  const distances: Measure3D[] = records.flatMap((r) =>
    r.kind === 'distance' ? [{ id: r.id, a: r.a, b: r.b }] : [],
  );
  const polygons: Polygon3D[] = records.flatMap((r) =>
    r.kind === 'points'
      ? [
          {
            id: r.id,
            points: r.points.map((x) => x.p),
            closed: r.closed,
            saved: r.saved,
            label: r.points.length >= 3 ? measureValue(r, m).text : null,
          },
        ]
      : [],
  );
  const highlight = [
    ...new Set([
      ...records.flatMap((r) => (r.kind === 'surfaces' ? r.facetIds : [])),
      ...(solarFacet ? [solarFacet] : []),
    ]),
  ];
  const gutterColour = gSettings.colour === 'matchRoof' ? variant.hex : GUTTER_COLOURS[gSettings.colour];
  const gutters: GutterDraw = useMemo(
    () => ({
      edgeIds: [...gutterEdges],
      pickable: eaveIds,
      showPickable: picking,
      color: gutterColour,
      radius: gSettings.size === '150' ? 0.09 : 0.075,
      boxy: gSettings.type === 'box',
      downpipes: g.downpipeSpots,
    }),
    [gutterEdges, eaveIds, picking, gutterColour, gSettings, g.downpipeSpots],
  );

  // ---------- quote summary for the request's notes ----------
  const notes = quoteNotes([
    t('notes.header'),
    `${t('notes.product')}: ${product.name}${product.variants.length > 1 ? `, ${t(`product.colourName.${variant.color}`)}` : ''} (${MANUFACTURERS.roofit.name})`,
    `${t('notes.modules')}: ≈ ${q.modules} × ${variant.powerW} W, ≈ ${formatKwp(q.kwp)}; ${t('notes.sheets')}: ≈ ${formatArea(q.sheetsM2)}`,
    `${t('notes.roofArea')}: ${formatArea(m.totals.areaSlopedM2)}${q.unfitM2 > 0 ? `; ${t('notes.tooFlat')}: ${formatArea(q.unfitM2)}` : ''}`,
    `${t('notes.gutters')}: ${formatLength(g.lengthM)}, ${g.downpipes} ${t('notes.downpipes')}; ${t(`gutter.types.${gSettings.type}`)}, ${t(`gutter.materials.${gSettings.material}`)}, ${t(`gutter.sizes.${gSettings.size}`)}, ${t(`gutter.colours.${gSettings.colour}`)}`,
    `${t('notes.access')}: ${t(`access.vehicles.${access.vehicle}`)}${access.crane ? `, ${t('access.crane')}` : ''}${access.notes ? `; ${access.notes}` : ''}`,
    `${t('quote.roofing')}: ${eur(roofingMaterials)}; ${t('quote.gutters')}: ${eur(g.total)}; ${t('quote.labour')}: ${eur(inst.labour)}; ${t('quote.extra')}: ${eur(inst.extra)}${adjustment ? `; ${t('quote.adjustment')}: ${eur(adjustment)}` : ''}; ${t('quote.vat', { pct: vatPct })}: ${eur(quote.vat)}; ${t('quote.total')}: ${eur(quote.total)}`,
    install.customText && `${t('install.additional')}: ${install.customText}`,
  ]);

  const alreadySent = submitted && address;
  const openQuote = () => {
    setQuoteSecOpen(true);
    setQuoteOpen(true);
    requestAnimationFrame(() => quoteRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  return (
    <div
      className="grid border-t border-line lg:h-[calc(100vh-4.75rem)] lg:grid-cols-[minmax(0,1fr)_25rem]"
      lang={locale}
    >
      {/* 3D model */}
      <div
        className={
          'relative h-[62vh] min-h-[380px] bg-[#B8D1F2] lg:h-full ' +
          (measuring || picking
            ? 'max-lg:sticky max-lg:top-0 max-lg:z-10 max-lg:h-[46vh] max-lg:min-h-[300px]'
            : '')
        }
      >
        <Roof3D
          className="h-full w-full"
          measurement={m}
          layout={product.category === 'solar' ? layout : null}
          selectedFacetId={null}
          onSelectFacet={onFacetClick}
          layers={{ walls: true, panels: true, edges: false }}
          measureMode={measuring && mode === 'distance'}
          measurements={distances}
          onMeasure={onMeasure}
          pointMode={measuring && mode === 'area' && method === 'points'}
          onPoint={onPoint}
          polygons={polygons}
          highlightFacetIds={highlight}
          roofColor={variant.hex}
          panelColor={variant.hex}
          gutters={gutters}
          edgePickMode={picking}
          onPickEdge={onPickEdge}
          appearance={appearance}
        />
        <div className="pointer-events-none absolute inset-x-4 top-4 flex items-start justify-between gap-3">
          <div className="pointer-events-auto max-w-[26rem] rounded-2xl border border-line bg-surface/90 px-4 py-2.5 backdrop-blur">
            <strong className="block text-[0.98rem]">
              {addressLabel.split(', ').slice(0, 2).join(', ')}
            </strong>
            <span className="text-xs text-ink-muted">{addressLabel.split(', ').slice(2).join(', ')}</span>
          </div>
          <div className="pointer-events-auto flex flex-wrap justify-end gap-2">
            <Link
              href={FLOW_PATHS.photos}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-surface/90 px-4 text-sm font-semibold hover:border-accent"
            >
              <span aria-hidden="true">‹</span> {t('back')}
            </Link>
            <Link
              href={FLOW_PATHS.address}
              className="inline-flex h-10 items-center rounded-full border border-line bg-surface/90 px-4 text-sm font-semibold hover:border-accent"
            >
              {t('editDetails')}
            </Link>
          </div>
        </div>
        <p className="pointer-events-none absolute bottom-4 left-4 rounded-full bg-surface/80 px-3 py-1.5 text-xs text-ink-muted">
          {picking ? t('gutter.pickHint') : t('hint')}
        </p>
      </div>

      {/* side panel */}
      <aside
        className="bg-surface pb-24 lg:overflow-y-auto lg:border-l lg:border-line lg:pb-0"
        aria-label={t('panelLabel')}
      >
        <SideSection title={t('roof.title')} defaultOpen>
          <RoofSummary m={m} q={q} />
        </SideSection>
        <SideSection
          title={t('measure.title')}
          open={measuring}
          onOpenChange={(open) => {
            if (open === measuring) return;
            setMeasuring(open);
            if (open) setPicking(false);
            else setRecords((rs) => dropOpen(rs));
          }}
        >
          <MeasurePanel
            m={m}
            mode={mode}
            method={method}
            records={records}
            current={current}
            demo={demo}
            onMode={(v) => {
              setRecords((rs) => dropOpen(rs));
              setMode(v);
            }}
            onMethod={(v) => {
              setRecords((rs) => dropOpen(rs));
              setMethod(v);
            }}
            onUndo={undo}
            onClear={() => setRecords((rs) => rs.filter((r) => r.saved))}
            onFinish={finishShape}
            onSave={saveAll}
            onDelete={(id) => setRecords((rs) => rs.filter((r) => r.id !== id))}
          />
        </SideSection>
        <SideSection title={t('solar.title')}>
          <SolarPotential m={m} layout={layout} demo={demo} selected={solarFacet} onSelect={setSolarFacet} />
        </SideSection>
        <SideSection title={t('products.title')} defaultOpen>
          <ProductList productId={productId} variantIdx={variantIdx} onChoose={chooseProduct} />
        </SideSection>
        <SideSection title={product.name} defaultOpen>
          <ProductDetail
            product={product}
            variant={variant}
            variantIdx={variantIdx}
            q={q}
            replaced={replaced}
            onVariant={(i) => {
              setVariantIdx(i);
              setReplaced(null);
            }}
          />
        </SideSection>
        <SideSection title={t('gutter.title')}>
          <GutterPanel
            g={g}
            settings={gSettings}
            overrides={gOver}
            picking={picking}
            onPicking={setPickingMode}
            onAll={() => setGutterEdges(new Set(eaveIds))}
            onSettings={setGSettings}
            onOverrides={setGOver}
          />
        </SideSection>
        <SideSection title={t('install.title')}>
          <InstallPanel
            i={install}
            r={inst}
            areaM2={q.fitM2}
            roofM2={m.totals.areaSlopedM2}
            g={g}
            perimeterM={perimeterM}
            storeys={storeys}
            kwp={q.kwp}
            solar={product.category === 'solar'}
            onChange={setInstall}
          />
        </SideSection>
        <SideSection title={t('access.title')}>
          <AccessPanel m={m} storeys={storeys} perimeterM={perimeterM} a={access} onChange={setAccess} />
        </SideSection>
        <SideSection title={t('quote.title')} id="quote" open={quoteSecOpen} onOpenChange={setQuoteSecOpen}>
          <div ref={quoteRef} className="grid gap-4">
            <div className="grid gap-2 rounded-2xl border border-line p-4 text-[0.93rem]">
              <QuoteLine label={t('quote.roofing')}>
                <span className="flex items-center gap-1.5 text-sm text-ink-muted">
                  <PriceInput
                    label={t('quote.roofing')}
                    value={roofingMaterials}
                    onChange={setRoofingMaterials}
                    className="w-28"
                  />
                  €
                </span>
              </QuoteLine>
              <QuoteLine label={t('quote.gutters')}>{eur(g.total)}</QuoteLine>
              <QuoteLine label={t('quote.labour')}>{eur(inst.labour)}</QuoteLine>
              <QuoteLine label={t('quote.extra')}>{eur(inst.extra)}</QuoteLine>
              <QuoteLine label={t('quote.adjustment')}>
                <span className="flex items-center gap-1.5 text-sm text-ink-muted">
                  <PriceInput
                    label={t('quote.adjustment')}
                    value={adjustment}
                    onChange={setAdjustment}
                    placeholder={t('install.optional')}
                    className="w-28"
                  />
                  €
                </span>
              </QuoteLine>
              <div className="border-t border-line pt-2">
                <QuoteLine label={t('quote.subtotal')}>{eur(quote.subtotal)}</QuoteLine>
              </div>
              <QuoteLine label={t('quote.vatLabel')}>
                <span className="flex items-center gap-1.5 text-sm">
                  <input
                    inputMode="decimal"
                    aria-label={t('quote.vatLabel')}
                    value={vatPct}
                    onChange={(e) => setVatPct(Number(e.target.value.replace(',', '.')) || 0)}
                    className="tabular h-9 w-14 rounded-[10px] border border-line bg-surface px-2 text-right font-semibold focus:border-accent focus:outline-none"
                  />
                  %<b className="tabular min-w-[5.5rem] text-right">{eur(quote.vat)}</b>
                </span>
              </QuoteLine>
              <div className="flex items-baseline justify-between gap-3 border-t border-line pt-2">
                <span>{t('quote.total')}</span>
                <strong className="tabular font-display text-2xl">{eur(quote.total)}</strong>
              </div>
              <Note className="text-xs">{t('quote.note')}</Note>
            </div>

            {alreadySent ? (
              <div className="grid gap-3 rounded-2xl bg-soft p-4">
                <p className="font-semibold">{t('quote.alreadySent')}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="justify-self-start"
                  onClick={() => router.push(statusPath(submitted.id, submitted.publicToken))}
                >
                  {t('quote.openStatus')}
                </Button>
              </div>
            ) : quoteOpen && address ? (
              <div className="grid gap-4 rounded-2xl border-2 border-accent p-4">
                <div className="flex items-start justify-between gap-3">
                  <strong>{t('quote.formTitle', { company: MANUFACTURERS.roofit.name })}</strong>
                  <button
                    type="button"
                    onClick={() => setQuoteOpen(false)}
                    className="text-sm font-semibold text-ink-muted underline"
                  >
                    {t('quote.cancel')}
                  </button>
                </div>
                <Note>{t('quote.formLead')}</Note>
                <ContactForm
                  address={address}
                  buildingId={buildingId}
                  photoIds={photoIds}
                  extraNotes={notes}
                  onSubmitted={(request) => {
                    setSubmitted(request);
                    router.push(statusPath(request.id, request.publicToken));
                  }}
                />
              </div>
            ) : (
              <Button
                variant="accent"
                size="lg"
                className="w-full"
                disabled={q.fitM2 === 0}
                onClick={openQuote}
              >
                {t('quote.request')}
              </Button>
            )}
          </div>
        </SideSection>
      </aside>

      {/* phones: product and total within thumb reach */}
      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-line bg-surface px-4 py-3 shadow-[0_-10px_30px_-20px_rgb(0_0_0/0.4)] lg:hidden">
        <div className="grid min-w-0">
          <strong className="truncate text-[0.95rem]">
            {product.name} · {MANUFACTURERS.roofit.name}
          </strong>
          <span className="text-sm text-ink-muted">
            {t('quote.mobileTotal', { total: eur(quote.total) })}
          </span>
        </div>
        <Button variant="accent" size="sm" onClick={openQuote}>
          {t('quote.request')}
        </Button>
      </div>
    </div>
  );
}

function QuoteLine({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span>{label}</span>
      <span className="tabular font-semibold">{children}</span>
    </div>
  );
}

function loadSaved(buildingId: string): MeasureRecord[] {
  try {
    const raw = window.localStorage.getItem(storageKey(buildingId));
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? (list as MeasureRecord[]).filter((r) => r && r.saved) : [];
  } catch {
    return [];
  }
}

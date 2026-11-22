'use client';

import { Logo } from '@/components/brand/Logo';
import type { EdgeType, PanelLayout, RoofMeasurement } from '@roofit/contracts';
import layoutJson from '@roofit/contracts/fixtures/layouts/pilliroo-11.json';
import measurementJson from '@roofit/contracts/fixtures/measurements/pilliroo-11.json';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Spinner,
  Table,
  Tabs,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useToast,
  type BadgeTone,
} from '@/components/ui';
import { api, ApiError, unwrap } from '@/lib/api';
import { formatAngle, formatArea, formatCount, formatKwh, formatKwp, formatLength } from '@/lib/format';
import { MOCK_ENABLED, readScenario } from '@/lib/mock/config';
import { EDGE_LEGEND, RoofPlanPreview } from './RoofPlanPreview';

// Developer showcase: texts here are for the team, not customers, so they are not in messages/.
const measurement = measurementJson as RoofMeasurement;
const layout = layoutJson as PanelLayout;

const STATUS_TONE: Record<string, BadgeTone> = {
  queued: 'neutral',
  measuring: 'info',
  measured: 'success',
  needs_manual_review: 'warning',
  failed: 'danger',
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5 border-t border-ink/70 pt-6">
      <h2 className="font-mono text-xs tracking-label text-ink-muted">{title}</h2>
      {children}
    </section>
  );
}

function Wordmark() {
  return (
    <span className="text-2xl font-semibold tracking-tight">
      <Logo />
    </span>
  );
}

function ApiCheck() {
  const [enabled, setEnabled] = useState(false);
  const [scenario, setScenario] = useState('—');
  const products = useQuery({
    queryKey: ['products'],
    queryFn: () => unwrap(api.GET('/v1/products')),
    enabled,
  });
  // Address search reacts to every scenario (empty → no results, errors → 502), products only to `slow`.
  const addresses = useQuery({
    queryKey: ['addresses', 'tamme'],
    queryFn: () => unwrap(api.GET('/v1/addresses/search', { params: { query: { q: 'tamme' } } })),
    enabled,
  });
  useEffect(
    () => setScenario(MOCK_ENABLED ? readScenario() : 'päris API'),
    [products.dataUpdatedAt, addresses.dataUpdatedAt, addresses.errorUpdatedAt],
  );
  const run = () => {
    if (!enabled) return setEnabled(true);
    void products.refetch();
    void addresses.refetch();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <Button onClick={run} loading={products.isFetching || addresses.isFetching}>
          Testi API-t
        </Button>
        <span className="font-mono text-xs text-ink-muted">
          GET /api/v1/products · /api/v1/addresses/search?q=tamme ·{' '}
          {MOCK_ENABLED ? `mock: ${scenario}` : 'päris API'}
        </span>
      </div>
      {addresses.isError ? (
        <ErrorState
          title="Aadressiotsing ebaõnnestus"
          description={
            addresses.error instanceof ApiError
              ? `${addresses.error.status} ${addresses.error.code ?? ''}`
              : String(addresses.error)
          }
        />
      ) : addresses.data ? (
        <p className="text-ink-muted" data-testid="addresses">
          Aadressid:{' '}
          {addresses.data.items.length
            ? addresses.data.items.map((a) => a.label).join(' · ')
            : 'tulemusi pole'}
        </p>
      ) : null}
      {products.isError ? (
        <ErrorState
          title="Päring ebaõnnestus"
          description={
            products.error instanceof ApiError
              ? `${products.error.status} ${products.error.code ?? ''}`
              : String(products.error)
          }
          action={
            <Button variant="secondary" size="sm" onClick={() => void products.refetch()}>
              Proovi uuesti
            </Button>
          }
        />
      ) : products.data ? (
        <ul className="flex flex-col gap-1" data-testid="products">
          {products.data.items.map((p) => (
            <li key={p.id} className="tabular">
              {p.name} · {p.powerWp} W · {formatLength(p.lengthM)} × {formatLength(p.widthM)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function RoofViewPreview() {
  const t = useTranslations('common');
  const [filter, setFilter] = useState<'all' | 'suitable'>('all');
  const [product, setProduct] = useState(layout.productId);
  const [showPanels, setShowPanels] = useState(true);
  const [showEdges, setShowEdges] = useState(true);
  const [selected, setSelected] = useState<string | null>('F2');
  const perFacet = new Map(layout.perFacet.map((f) => [f.facetId, f]));
  const facets = measurement.facets.filter((f) => filter === 'all' || perFacet.get(f.id)?.included);

  return (
    <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)_minmax(0,26rem)]">
      <Card title="Kihid ja paigutus" className="self-start">
        <div className="flex flex-col gap-6">
          <Tabs
            variant="segmented"
            label="Tahkude filter"
            className="w-full"
            value={filter}
            onChange={setFilter}
            items={[
              { value: 'all', label: 'Kõik tahud' },
              { value: 'suitable', label: 'Paneelidele' },
            ]}
          />
          <Select
            label="Toode"
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            options={[
              { value: 'roofit-nuclick-180', label: 'NuClick 180 W' },
              { value: 'roofit-nuclick-210', label: 'NuClick 210 W' },
            ]}
          />
          <div className="flex flex-col gap-3">
            <Checkbox
              label="Näita paneele"
              checked={showPanels}
              onChange={(e) => setShowPanels(e.target.checked)}
            />
            <Checkbox
              label="Näita servi"
              checked={showEdges}
              onChange={(e) => setShowEdges(e.target.checked)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Räästas" defaultValue="0,3" unit="m" inputMode="decimal" />
            <Input label="Hari" defaultValue="0,3" unit="m" inputMode="decimal" />
          </div>
          <Button variant="link" trailingArrow className="self-start">
            Arvuta uuesti
          </Button>
        </div>
      </Card>

      <div className="flex min-h-[22rem] flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <p className="font-display text-4xl italic leading-none">Pilliroo tn 11</p>
          <div className="flex gap-4 font-mono text-xs text-ink-muted">
            <span>{formatArea(measurement.totals.areaSlopedM2)} katust</span>
            <span>{formatKwp(layout.totals.kwp)}</span>
            <span>{formatKwh(layout.totals.annualKwh)}/a</span>
          </div>
        </div>
        <div className="relative flex-1 border border-line bg-surface p-4">
          <RoofPlanPreview
            measurement={measurement}
            layout={layout}
            selectedFacetId={selected}
            onSelectFacet={setSelected}
            showPanels={showPanels}
            showEdges={showEdges}
          />
          <span className="absolute left-4 top-4 font-mono text-[11px] text-ink-muted">
            Plaan · 3D-vaade tuleb FE-6-s
          </span>
        </div>
        {showEdges && (
          <ul className="flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs text-ink-muted">
            {(Object.keys(EDGE_LEGEND) as EdgeType[]).map((type) => (
              <li key={type} className="flex items-center gap-2">
                <svg width="24" height="6" aria-hidden="true">
                  <line
                    x1="0"
                    y1="3"
                    x2="24"
                    y2="3"
                    stroke={EDGE_LEGEND[type].stroke}
                    strokeWidth={EDGE_LEGEND[type].width}
                    strokeDasharray={EDGE_LEGEND[type].dash}
                  />
                </svg>
                {t(`edgeType.${type}`)}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="self-start">
        <Table>
          <THead>
            <TR>
              <TH>Tahk</TH>
              <TH>Suund</TH>
              <TH numeric>Kalle</TH>
              <TH numeric>Pindala</TH>
              <TH numeric>Paneele</TH>
            </TR>
          </THead>
          <TBody>
            {facets.map((f) => {
              const pf = perFacet.get(f.id);
              return (
                <TR
                  key={f.id}
                  selected={f.id === selected}
                  onClick={() => setSelected(f.id)}
                  className="cursor-pointer hover:bg-ink/5"
                >
                  <TD className="font-mono">{f.id}</TD>
                  <TD>{t(`orientation.${f.orientation}`)}</TD>
                  <TD numeric>{formatAngle(f.pitchDeg)}</TD>
                  <TD numeric>{formatArea(f.areaSlopedM2)}</TD>
                  <TD numeric>
                    {pf?.included ? (
                      formatCount(pf.panelCount)
                    ) : (
                      <span className="text-ink-muted">
                        {t(`excludedReason.${pf?.excludedReason ?? 'EXCLUDED_BY_USER'}`)}
                      </span>
                    )}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </div>
    </div>
  );
}

export function DevUi() {
  const t = useTranslations('common');
  const toast = useToast();
  const [tab, setTab] = useState<'map' | 'measurements' | 'layout' | 'report'>('map');
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <div className="mx-auto flex max-w-[90rem] flex-col gap-12 px-4 pb-24 sm:px-8">
      <header className="flex items-center justify-between py-6">
        <span className="font-display text-2xl italic">Arendus</span>
        <Wordmark />
        <span className="font-mono text-sm">ET</span>
      </header>

      <div className="flex flex-col gap-3">
        <h1 className="font-display text-6xl italic leading-none sm:text-7xl">Komponendid</h1>
        <p className="max-w-2xl text-lg text-ink-muted">
          FE-0 kujunduskeel: Roofiti grafiit ja oranž, Talsinki soe taust, peenikesed jooned ja suur
          kaldkirjas pealkiri. Tokenid: <code className="font-mono text-sm">globals.css</code>, juhend:{' '}
          <code className="font-mono text-sm">docs/design/README.md</code>.
        </p>
      </div>

      <Section title="3D-VAATE PAIGUTUS · EELVAADE (FE-6)">
        <RoofViewPreview />
      </Section>

      <Section title="API (FE-0.2 / FE-0.3)">
        <ApiCheck />
      </Section>

      <Section title="VÄRVID JA KIRI">
        <div className="flex flex-wrap gap-3">
          {[
            'paper',
            'surface',
            'ink',
            'ink-muted',
            'line',
            'graphite',
            'accent',
            'accent-strong',
            'success',
            'warning',
            'danger',
            'info',
          ].map((c) => (
            <div key={c} className="flex w-28 flex-col gap-1.5">
              <span className="h-14 border border-ink/20" style={{ background: `rgb(var(--${c}))` }} />
              <span className="font-mono text-[11px] text-ink-muted">{c}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <p className="font-display text-5xl italic">Katus, mis toodab</p>
          <p className="text-2xl">Inter Tight · põhitekst ja pealkirjad</p>
          <p className="font-mono text-sm tracking-label text-ink-muted">
            IBM PLEX MONO · SILDID JA FILTRID · 0123456789
          </p>
        </div>
      </Section>

      <Section title="NUPUD">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Saada päring</Button>
          <Button variant="accent">Vaata pakkumist</Button>
          <Button variant="secondary">Tühista</Button>
          <Button variant="ghost">Vähem</Button>
          <Button variant="link" trailingArrow>
            Vaata katuse mõõte
          </Button>
          <Button loading>Saadan</Button>
          <Button disabled>Keelatud</Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm">Väike</Button>
          <Button size="md">Keskmine</Button>
          <Button size="lg">Suur</Button>
        </div>
      </Section>

      <Section title="VORMID">
        <div className="grid max-w-3xl gap-6 sm:grid-cols-2">
          <Input label="Aadress" placeholder="nt Pilliroo tn 11, Tammiste" />
          <Input label="E-post" type="email" defaultValue="mari@" error="Vigane e-posti aadress" />
          <Input label="Servakaugus" defaultValue="0,3" unit="m" hint="Vaba riba serva ääres" />
          <Select
            label="Müügi staatus"
            defaultValue="in_progress"
            options={(['new', 'in_progress', 'quoted', 'closed'] as const).map((s) => ({
              value: s,
              label: t(`salesStatus.${s}`),
            }))}
          />
          <Checkbox label="Nõustun andmete töötlemisega" />
          <Checkbox label="Kohustuslik" error="Nõusolek on kohustuslik" />
        </div>
      </Section>

      <Section title="MÄRGID JA VAHELEHED">
        <div className="flex flex-wrap gap-2">
          {(['queued', 'measuring', 'measured', 'needs_manual_review', 'failed'] as const).map((s) => (
            <Badge key={s} tone={STATUS_TONE[s]}>
              {t(`measurementStatus.${s}`)}
            </Badge>
          ))}
          <Badge tone="accent">Valitud</Badge>
        </div>
        <Tabs
          label="Päringu vahelehed"
          value={tab}
          onChange={setTab}
          items={[
            { value: 'map', label: 'Kaart' },
            { value: 'measurements', label: 'Mõõdud' },
            { value: 'layout', label: 'Paigutus' },
            { value: 'report', label: 'Aruanne' },
          ]}
        />
      </Section>

      <Section title="OLEKUD">
        <div className="grid gap-6 md:grid-cols-3">
          <div className="flex items-center justify-center border border-line p-8">
            <Spinner label={t('states.loading')} />
          </div>
          <EmptyState
            title="Päringuid veel pole"
            description="Uued päringud ilmuvad siia kohe, kui klient need saadab."
            action={
              <Button variant="secondary" size="sm">
                Värskenda
              </Button>
            }
          />
          <ErrorState
            title={t('states.error')}
            description={t('states.networkError')}
            action={
              <Button variant="secondary" size="sm">
                {t('actions.retry')}
              </Button>
            }
          />
        </div>
      </Section>

      <Section title="DIALOOG JA TEATED">
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => setDialogOpen(true)}>
            Ava dialoog
          </Button>
          <Button variant="secondary" onClick={() => toast('Märkmed salvestatud', 'success')}>
            Näita teadet
          </Button>
          <Button variant="secondary" onClick={() => toast('Salvestamine ebaõnnestus', 'error')}>
            Näita veateadet
          </Button>
        </div>
        <Dialog
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          title="Mõõda uuesti?"
          description="Praegune mõõtmine ja paigutus asendatakse uuega. See võtab umbes minuti."
          footer={
            <>
              <Button variant="ghost" onClick={() => setDialogOpen(false)}>
                {t('actions.cancel')}
              </Button>
              <Button
                onClick={() => {
                  setDialogOpen(false);
                  toast('Mõõtmine käivitatud');
                }}
              >
                {t('actions.confirm')}
              </Button>
            </>
          }
        />
      </Section>
    </div>
  );
}

'use client';

// The customer's measured roof: LOD2 building (Facet.vertexHeightsM) with the contract PanelLayout
// as a toggleable overlay. Panel positions come from roofView — we do not recompute a layout.
import type { PublicRoofView } from '@roofit/contracts';
import type { FacadeAppearance } from '../facade';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useMemo, useState } from 'react';
import { hasVertexHeights } from '@/components/roof/plan-geometry';
import { Checkbox } from '@/components/ui/Checkbox';
import { Spinner } from '@/components/ui/Spinner';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/Table';
import { cn } from '@/lib/cn';
import { formatAngle, formatCount, formatKwh, formatKwp } from '@/lib/format';
import type { LayoutOverlayLayers } from './LayoutOverlay3D';

const VIEW_SIZE = 'h-[55vh] min-h-[320px] w-full lg:h-[520px]';

const LayoutOverlay3D = dynamic(() => import('@/features/customer/components/LayoutOverlay3D'), {
  ssr: false,
  loading: () => (
    <div className={cn(VIEW_SIZE, 'flex items-center justify-center')}>
      <Spinner />
    </div>
  ),
});

function layoutTotals(view: PublicRoofView) {
  let panelCount = 0;
  let kwp = 0;
  let annualKwh = 0;
  for (const p of view.perFacet) {
    if (!p.included) continue;
    panelCount += p.panelCount;
    kwp += p.kwp;
    annualKwh += p.annualKwh;
  }
  return { panelCount, kwp, annualKwh };
}

function Swatch({ className, label, color }: { className?: string; label: string; color?: string }) {
  return (
    <li className="flex items-center gap-2">
      <span
        className={cn('h-3 w-3 shrink-0 border border-ink/40', className)}
        style={color ? { backgroundColor: color } : undefined}
        aria-hidden="true"
      />
      <span>{label}</span>
    </li>
  );
}

export function RoofResult({
  view,
  appearance,
  readingPhotos = false,
  photoReadFailed = false,
}: {
  view: PublicRoofView;
  appearance?: FacadeAppearance | null;
  readingPhotos?: boolean;
  photoReadFailed?: boolean;
}) {
  const t = useTranslations('customer.status');
  const tc = useTranslations('common');
  const [selected, setSelected] = useState<string | null>(null);
  const [layers, setLayers] = useState<LayoutOverlayLayers>({ walls: true, panels: true });
  const select = (id: string) => setSelected((cur) => (cur === id ? null : id));
  const toggle = (key: keyof LayoutOverlayLayers) => setLayers((cur) => ({ ...cur, [key]: !cur[key] }));

  const canDraw3d = hasVertexHeights(view);
  const totals = useMemo(() => layoutTotals(view), [view]);
  const facetById = new Map(view.facets.map((f) => [f.id, f]));
  const rows = view.perFacet.filter((p) => facetById.has(p.facetId));

  return (
    <section className="flex flex-col gap-6" aria-labelledby="roof-result-title" data-testid="roof-result">
      <div className="flex flex-col gap-2 border-t border-ink/70 pt-6">
        <h2 id="roof-result-title" className="font-display text-4xl italic leading-none">
          {t('roofViewTitle')}
        </h2>
        <p className="max-w-2xl text-ink-muted">{t('roofViewLead')}</p>
      </div>

      {canDraw3d ? (
        <div className="flex flex-col gap-3" data-testid="layout-overlay">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <ul
              className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs tracking-label text-ink-muted"
              data-testid="layout-overlay-legend"
            >
              <Swatch
                className={appearance?.wallColor ? undefined : 'bg-[#6a6e72]'}
                color={appearance?.wallColor || undefined}
                label={t('legendBuilding')}
              />
              <Swatch className="bg-graphite" label={t('legendPanels')} />
              <Swatch className="bg-accent" label={t('legendSelected')} />
            </ul>
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              <Checkbox label={t('showWalls')} checked={layers.walls} onChange={() => toggle('walls')} />
              <Checkbox label={t('showPanels')} checked={layers.panels} onChange={() => toggle('panels')} />
            </div>
          </div>

          <div className="relative">
            <LayoutOverlay3D
              view={view}
              appearance={appearance}
              selectedFacetId={selected}
              onSelectFacet={select}
              layers={layers}
              className={cn(VIEW_SIZE, 'overflow-hidden rounded-panel border border-line bg-surface')}
            />
            <p
              className="pointer-events-none absolute left-3 top-3 rounded-panel border border-ink/20 bg-surface/90 px-3 py-1.5 font-mono text-xs tracking-label text-ink shadow-sm"
              data-testid="layout-overlay-stats"
            >
              {t('overlayStats', {
                panels: formatCount(totals.panelCount),
                kwp: formatKwp(totals.kwp),
                kwh: formatKwh(totals.annualKwh),
              })}
            </p>
          </div>
          <p className="text-sm text-ink-muted">{t('roofViewHint')}</p>
          <p className="text-sm text-ink-muted">{t('lod2Note')}</p>
          <p className="text-sm text-ink-muted">{t('facade.guide')}</p>
          {readingPhotos && <p className="text-sm text-ink-muted">{t('facade.working')}</p>}
          {photoReadFailed && <p className="text-sm text-danger">{t('facade.failed')}</p>}
          {appearance && !readingPhotos && <p className="text-sm text-ink-muted">{appearance.note}</p>}
        </div>
      ) : (
        <p className="text-sm text-ink-muted">{t('no3d')}</p>
      )}

      <div className="flex flex-col gap-3">
        <h3 className="font-mono text-xs tracking-label text-ink-muted">{t('layoutTitle')}</h3>
        <div className="overflow-x-auto">
          <Table data-testid="customer-layout-table">
            <THead>
              <TR>
                <TH>{t('roofSide')}</TH>
                <TH numeric>{t('pitch')}</TH>
                <TH numeric>{t('panels')}</TH>
                <TH numeric>{t('power')}</TH>
                <TH numeric>{t('perYear')}</TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((p, i) => {
                const f = facetById.get(p.facetId)!;
                return (
                  <TR
                    key={p.facetId}
                    selected={p.facetId === selected}
                    onClick={() => select(p.facetId)}
                    className="cursor-pointer hover:bg-ink/5"
                  >
                    <TD>
                      <span className="font-mono text-xs text-ink-muted">{i + 1}</span>{' '}
                      {tc(`orientation.${f.orientation}`)}
                    </TD>
                    <TD numeric>{formatAngle(f.pitchDeg)}</TD>
                    {p.included ? (
                      <>
                        <TD numeric>{formatCount(p.panelCount)}</TD>
                        <TD numeric>{formatKwp(p.kwp)}</TD>
                        <TD numeric>{formatKwh(p.annualKwh)}</TD>
                      </>
                    ) : (
                      <TD numeric colSpan={3} className="text-ink-muted">
                        {t('noPanels', {
                          reason: tc(`excludedReason.${p.excludedReason ?? 'EXCLUDED_BY_USER'}`),
                        })}
                      </TD>
                    )}
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </div>
      </div>
    </section>
  );
}

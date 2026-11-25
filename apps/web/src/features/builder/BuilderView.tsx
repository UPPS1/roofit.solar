'use client';

// Builder view: the house in 3D with point-to-point measuring on the roof and the walls, and the walls,
// windows and doors in metres (walls stand in from the roof outline by the eave overhang, CC-16).
// The same view for a demo house (fixtures) and for a request (admin).
import type { PanelLayout, RoofMeasurement } from '@roofit/contracts';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { measureParts, type Vec3 } from '@/components/roof/plan-geometry';
import type { Measure3D, Roof3DLayers } from '@/components/roof/Roof3D';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Spinner } from '@/components/ui/Spinner';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/Table';
import { MeasurementTables } from '@/features/admin/components/MeasurementTables';
import { MeasurePanel, type MeasureSurface } from '@/features/admin/components/MeasurePanel';
import type { FacadeAppearance } from '@/features/customer/facade';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { builderCsv, builderDims, type Compass } from './dims';

const VIEW_HEIGHT = 'h-[60vh] min-h-[380px] lg:h-[78vh] lg:min-h-[620px]';

const Roof3D = dynamic(() => import('@/components/roof/Roof3D'), {
  ssr: false,
  loading: () => (
    <div className={cn(VIEW_HEIGHT, 'flex items-center justify-center')}>
      <Spinner />
    </div>
  ),
});

/** Builders read centimetres: 8.94 → "8,94 m". */
const metres = (m: number) => `${formatNumber(m, 2)} m`;

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-ink/70 pt-5">
      <h2 className="font-mono text-xs tracking-label text-ink-muted">{title}</h2>
      {note && <p className="max-w-3xl text-sm text-ink-muted">{note}</p>}
      {children}
    </section>
  );
}

export function BuilderView({
  address,
  measurement,
  layout,
  facade,
  back,
}: {
  address: string;
  measurement: RoofMeasurement;
  layout?: PanelLayout | null;
  facade?: FacadeAppearance | null;
  /** A link back (the request in the admin). */
  back?: ReactNode;
}) {
  const t = useTranslations('builder');
  const tc = useTranslations('common');
  const [layers, setLayers] = useState<Roof3DLayers>({ walls: true, panels: false, edges: true });
  const toggle = (k: keyof Roof3DLayers) => setLayers((l) => ({ ...l, [k]: !l[k] }));
  const [measuring, setMeasuring] = useState(true);
  const [surface, setSurface] = useState<MeasureSurface>('facade');
  const [measures, setMeasures] = useState<Measure3D[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const addMeasure = useCallback(
    (a: Vec3, b: Vec3) => setMeasures((ms) => [...ms, { id: `${Date.now()}-${ms.length}`, a, b }]),
    [],
  );
  const walls = useMemo(() => builderDims(measurement, facade), [measurement, facade]);
  const corner = (side: Compass) => t(`corner.${side}`);
  const facing = (deg: number) => {
    const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
    return tc(`orientation.${names[Math.round((((deg % 360) + 360) % 360) / 45) % 8]!}`);
  };
  const photoEaves = (facade?.eaves?.length ?? 0) > 0 || (facade?.eaveOverhangM ?? 0) > 0;
  const source = photoEaves ? 'photos' : (measurement.building.overhangSource ?? 'default');

  const download = () => {
    const csv = builderCsv(
      walls,
      measures.map((m, i) => {
        const p = measureParts(m.a, m.b);
        return {
          label: t('measureLabel', { n: i + 1 }),
          lengthM: p.total,
          horizontalM: p.horizontal,
          verticalM: p.vertical,
        };
      }),
      { wall: t('csvWall'), opening: t('csvOpening'), measure: t('csvMeasure'), header: t('csvHeader') },
    );
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${address.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}-moodud.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-8 pt-8" data-testid="builder-view">
      <header className="flex flex-col gap-2">
        <p className="font-mono text-xs tracking-label text-ink-muted">{t('eyebrow', { address })}</p>
        <h1 className="font-display text-5xl italic leading-none">{t('title')}</h1>
        <p className="max-w-3xl text-ink-muted">{t('intro')}</p>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button size="sm" variant="secondary" onClick={download}>
            {t('csv')}
          </Button>
          {back}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]">
        <Roof3D
          measurement={measurement}
          layout={layout ?? null}
          selectedFacetId={selected}
          onSelectFacet={setSelected}
          layers={layers}
          measureMode={measuring}
          measureSurface={surface}
          measurements={measures}
          onMeasure={addMeasure}
          appearance={facade ?? null}
          className={cn(VIEW_HEIGHT, 'overflow-hidden rounded-panel border border-line bg-surface')}
        />
        <div className="flex min-w-0 flex-col gap-6 self-start">
          <MeasurePanel
            active={measuring}
            onToggle={() => setMeasuring((v) => !v)}
            surface={surface}
            onSurface={(s) => {
              setSurface(s);
              if (s === 'facade') setLayers((l) => ({ ...l, walls: true }));
            }}
            measures={measures}
            onRemove={(id) => setMeasures((ms) => ms.filter((m) => m.id !== id))}
            onClear={() => setMeasures([])}
          />
          <Card title={t('layers')}>
            <div className="flex flex-col gap-3">
              <Checkbox label={t('walls')} checked={layers.walls} onChange={() => toggle('walls')} />
              <Checkbox label={t('edges')} checked={layers.edges} onChange={() => toggle('edges')} />
              {layout && (
                <Checkbox label={t('panels')} checked={layers.panels} onChange={() => toggle('panels')} />
              )}
            </div>
          </Card>
        </div>
      </div>

      <Section title={t('wallsTitle')} note={facade ? t('wallsNote') : t('noFacade')}>
        <div className="overflow-x-auto">
          <Table>
            <THead>
              <TR>
                <TH>{t('col.wall')}</TH>
                <TH>{t('col.facing')}</TH>
                <TH className="text-right">{t('col.outline')}</TH>
                <TH className="text-right">{t('col.length')}</TH>
                <TH className="text-right">{t('col.overhang')}</TH>
                <TH className="text-right">{t('col.eaveHeight')}</TH>
                <TH className="text-right">{t('col.topHeight')}</TH>
                <TH className="text-right">{t('col.openings')}</TH>
              </TR>
            </THead>
            <TBody>
              {walls.map((w) => (
                <TR key={w.id}>
                  <TD className="font-mono">{w.id}</TD>
                  <TD>{facing(w.facingDeg)}</TD>
                  <TD className="tabular text-right">{metres(w.outlineM)}</TD>
                  <TD className="tabular text-right font-medium">{metres(w.wallM)}</TD>
                  <TD className="tabular text-right">{metres(w.overhangM)}</TD>
                  <TD className="tabular text-right">{metres(w.eaveHeightM)}</TD>
                  <TD className="tabular text-right">{metres(w.topHeightM)}</TD>
                  <TD className="tabular text-right">{w.openings.length}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      </Section>

      {facade && (
        <Section title={t('openingsTitle')} note={t('openingsNote')}>
          {walls.every((w) => w.openings.length === 0) ? (
            <p className="text-sm text-ink-muted">{t('noOpenings')}</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>{t('ocol.wall')}</TH>
                    <TH>{t('ocol.kind')}</TH>
                    <TH className="text-right">{t('ocol.width')}</TH>
                    <TH className="text-right">{t('ocol.height')}</TH>
                    <TH className="text-right">{t('ocol.sill')}</TH>
                    <TH className="text-right">{t('ocol.from')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {walls.flatMap((w) =>
                    [...w.openings]
                      .sort((a, b) => a.fromCornerM - b.fromCornerM)
                      .map((o, i) => (
                        <TR key={`${w.id}-${i}`}>
                          <TD className="font-mono">{w.id}</TD>
                          <TD>{o.gable ? t('kind.gable') : t(`kind.${o.kind}`)}</TD>
                          <TD className="tabular text-right">{metres(o.widthM)}</TD>
                          <TD className="tabular text-right">{metres(o.heightM)}</TD>
                          <TD className="tabular text-right">{o.gable ? '—' : metres(o.sillM)}</TD>
                          <TD className="tabular text-right">
                            {o.gable ? '—' : `${metres(Math.max(0, o.fromCornerM))} ${corner(w.fromSide)}`}
                          </TD>
                        </TR>
                      )),
                  )}
                </TBody>
              </Table>
            </div>
          )}
        </Section>
      )}

      <Section title={t('roofTitle')}>
        <MeasurementTables measurement={measurement} selectedFacetId={selected} onSelectFacet={setSelected} />
      </Section>

      <Section title={t('sourceTitle')}>
        <ul className="flex max-w-3xl flex-col gap-2 text-sm text-ink-muted">
          <li>{t(`source.${source}`)}</li>
          {facade?.note && <li>{facade.note}</li>}
          <li>{t('precision')}</li>
        </ul>
      </Section>
    </div>
  );
}

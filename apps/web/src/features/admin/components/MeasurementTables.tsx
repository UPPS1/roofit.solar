'use client';

// Measurement tables (FE-6.3): summary, facets, drainage, obstacles, warnings. Terms come from the glossary
// (roof-measurements.md §1), rounding from §2 via format.ts. Facet rows share the selection with the map.
import type { RoofMeasurement } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/Table';
import { formatAngle, formatArea, formatCount, formatLength } from '@/lib/format';
import { bbox, EDGE_ORDER, localProjection, outerRing } from '@/components/roof/plan-geometry';
import { EdgeSwatch } from './EdgeLegend';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t border-ink/70 pt-5">
      <h2 className="font-mono text-xs tracking-label text-ink-muted">{title}</h2>
      {children}
    </section>
  );
}

function Stat({ label, value, extra }: { label: ReactNode; value: string; extra?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="tabular flex flex-wrap items-center gap-2 text-xl">
        {value}
        {extra}
      </dd>
    </div>
  );
}

/** Obstacle footprint dimensions in the horizontal plane, independent of its angle on the map. */
function obstacleSize(ring: readonly (readonly number[])[]): string {
  if (ring.length < 4) return '—';
  const [lon0 = 0, lat0 = 0] = ring[0] ?? [];
  const project = localProjection(lon0, lat0);
  const points = ring.map(project);
  let best = { width: 0, length: 0, area: Infinity };
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[i + 1]!;
    const distance = Math.hypot(x1 - x0, y1 - y0);
    if (distance === 0) continue;
    const c = (x1 - x0) / distance;
    const s = (y1 - y0) / distance;
    const bounds = bbox(points.map(([x, y]) => [x * c + y * s, -x * s + y * c]));
    const width = bounds.maxX - bounds.minX;
    const length = bounds.maxY - bounds.minY;
    const area = width * length;
    if (area < best.area) best = { width, length, area };
  }
  if (!Number.isFinite(best.area)) return '—';
  return `${formatLength(Math.min(best.width, best.length))} × ${formatLength(Math.max(best.width, best.length))}`;
}

export function MeasurementTables({
  measurement: m,
  selectedFacetId,
  onSelectFacet,
}: {
  measurement: RoofMeasurement;
  selectedFacetId: string | null;
  onSelectFacet: (id: string) => void;
}) {
  const t = useTranslations('admin.tables');
  const tc = useTranslations('common');
  const d = m.drainage;
  const obstaclesUnknown = m.warnings.some((warning) => warning.code === 'OBSTACLES_UNKNOWN');

  return (
    <div className="flex flex-col gap-10" data-testid="measurement-tables">
      <Section title={t('summary')}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
          <Stat label={t('facetCount')} value={formatCount(m.totals.facetCount)} />
          <Stat label={t('areaPlan')} value={formatArea(m.totals.areaPlanM2)} />
          <Stat label={t('areaSloped')} value={formatArea(m.totals.areaSlopedM2)} />
        </dl>
        <p className="text-sm text-ink-muted">{t('areaHelp')}</p>
        <h3 className="mt-2 text-sm text-ink-muted">{t('edgeLengths')}</h3>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
          {EDGE_ORDER.map((type) => (
            <Stat
              key={type}
              label={
                <span className="flex items-center gap-2">
                  <EdgeSwatch type={type} />
                  {tc(`edgeType.${type}`)}
                </span>
              }
              value={formatLength(m.totals.edgeLengthsM[type])}
            />
          ))}
        </dl>
      </Section>

      <Section title={t('facets')}>
        <div className="overflow-x-auto">
          <Table data-testid="facet-table">
            <THead>
              <TR>
                <TH>{t('facet')}</TH>
                <TH numeric>{t('areaPlan')}</TH>
                <TH numeric>{t('areaSloped')}</TH>
                <TH numeric>{t('pitch')}</TH>
                <TH numeric>{t('azimuth')}</TH>
                <TH>{t('orientation')}</TH>
              </TR>
            </THead>
            <TBody>
              {m.facets.map((f) => (
                <TR
                  key={f.id}
                  selected={f.id === selectedFacetId}
                  onClick={() => onSelectFacet(f.id)}
                  className="cursor-pointer hover:bg-ink/5"
                >
                  <TD className="font-mono">{f.id}</TD>
                  <TD numeric>{formatArea(f.areaPlanM2)}</TD>
                  <TD numeric>{formatArea(f.areaSlopedM2)}</TD>
                  <TD numeric>{formatAngle(f.pitchDeg)}</TD>
                  <TD numeric>{f.orientation === 'FLAT' ? '—' : formatAngle(f.azimuthDeg)}</TD>
                  <TD>{f.orientation === 'FLAT' ? '—' : tc(`orientation.${f.orientation}`)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      </Section>

      <Section title={t('drainage')}>
        <p className="text-sm text-ink-muted">{t('drainageHelp')}</p>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
          <Stat label={t('gutterLength')} value={formatLength(d.gutterLengthM)} />
          <Stat label={t('downpipes')} value={formatCount(d.downpipes)} />
          <Stat label={t('downpipeLength')} value={formatLength(d.downpipeLengthM)} />
          <Stat label={t('outlets')} value={formatCount(d.outlets)} />
          <Stat label={t('endCaps')} value={formatCount(d.endCaps)} />
          <Stat label={t('insideCorners')} value={formatCount(d.insideCorners)} />
          <Stat label={t('outsideCorners')} value={formatCount(d.outsideCorners)} />
          <Stat
            label={t('eaveHeight')}
            value={formatLength(m.building.eaveHeightM)}
            extra={m.building.eaveHeightEstimated ? <Badge tone="warning">{t('estimated')}</Badge> : null}
          />
          <Stat label={t('ridgeHeight')} value={formatLength(m.building.ridgeHeightM)} />
        </dl>
        <h3 className="mt-2 text-sm text-ink-muted">{t('gutterRuns')}</h3>
        <div className="overflow-x-auto">
          <Table>
            <THead>
              <TR>
                <TH>{t('run')}</TH>
                <TH numeric>{t('length')}</TH>
                <TH>{t('loop')}</TH>
                <TH numeric>{t('downpipes')}</TH>
              </TR>
            </THead>
            <TBody>
              {d.gutterRuns.map((r) => (
                <TR key={r.id}>
                  <TD className="font-mono">{r.id}</TD>
                  <TD numeric>{formatLength(r.lengthM)}</TD>
                  <TD>{r.closedLoop ? t('closed') : t('open')}</TD>
                  <TD numeric>{formatCount(r.downpipes)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
        <p className="text-sm text-ink-muted">
          {t('rules', {
            max: formatLength(d.rules.maxGutterPerDownpipeM),
            height: formatLength(d.rules.defaultEaveHeightM),
          })}
        </p>
      </Section>

      <Section title={t('obstacles')}>
        {m.obstacles.length === 0 ? (
          <p className="text-ink-muted">{t(obstaclesUnknown ? 'obstaclesUnknown' : 'noObstacles')}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <THead>
                <TR>
                  <TH>{t('type')}</TH>
                  <TH>{t('facet')}</TH>
                  <TH numeric>{t('size')}</TH>
                  <TH numeric>{t('height')}</TH>
                </TR>
              </THead>
              <TBody>
                {m.obstacles.map((o) => (
                  <TR key={o.id}>
                    <TD>{tc(`obstacleType.${o.type}`)}</TD>
                    <TD className="font-mono">{o.facetId ?? '—'}</TD>
                    <TD numeric>{obstacleSize(outerRing(o.polygon))}</TD>
                    <TD numeric>{formatLength(o.heightM)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        )}
      </Section>

      <Section title={t('warnings')}>
        {m.warnings.length === 0 ? (
          <p className="text-ink-muted">{t('noWarnings')}</p>
        ) : (
          <ul className="flex flex-col gap-2" data-testid="warnings">
            {m.warnings.map((w, i) => (
              <li key={`${w.code}-${w.facetId ?? ''}-${i}`} className="flex flex-wrap items-center gap-3">
                <Badge tone="warning">{w.code}</Badge>
                <span>{tc(`warning.${w.code}`)}</span>
                {w.facetId && (
                  <button
                    type="button"
                    onClick={() => onSelectFacet(w.facetId!)}
                    className="font-mono text-sm underline underline-offset-4 hover:text-accent-strong"
                  >
                    {w.facetId}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

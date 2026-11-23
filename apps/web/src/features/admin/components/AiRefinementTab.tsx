'use client';

// AI tab (AI-1, CC-6): the AI agent compared the measured roof with the orthophoto. Shadow mode: its
// suggestions (missing obstacles, facets that do not match the photo) are shown next to the plan and
// never change the measurement or the layout. An employee can start a new review.
import type { FacetFinding, RefinementObstacle, RoofPhoto, RoofRefinement } from '@roofit/contracts';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/Table';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatCount, formatKwp, formatNumber } from '@/lib/format';
import { photoUrl, useRoofPhotos } from '../api/photos';
import { useRefinements, useStartRefinement, type RefinementTarget } from '../api/refinements';
import { hasCaptureInfo } from '../photo-sides';
import type { RoofSource } from '../roof-source';
import { PhotosByWall } from './PhotosByWall';
import { RoofMap } from './RoofMap';

const STATUS_TONE: Record<RoofRefinement['status'], BadgeTone> = {
  queued: 'neutral',
  running: 'info',
  completed: 'success',
  failed: 'danger',
};

const percent = (v: number | null) => (v === null ? '—' : `${formatNumber(v * 100)} %`);

function StartError({ error }: { error: unknown }) {
  const t = useTranslations('admin.ai');
  const code = error instanceof ApiError ? error.problem?.code : undefined;
  const key =
    code === 'AI_DISABLED' || code === 'NO_MEASUREMENT' || code === 'REFINEMENT_RUNNING' ? code : 'generic';
  return (
    <p role="alert" className="text-sm text-danger">
      {t(`startError.${key}`)}
    </p>
  );
}

function Impact({ r }: { r: RoofRefinement }) {
  const t = useTranslations('admin.ai');
  const i = r.layoutImpact;
  if (!i) return null;
  const lost = i.panelCountBefore - i.panelCountAfter;
  return (
    <div
      className={cn(
        'flex flex-col gap-1 border-l-2 px-4 py-3',
        lost > 0 ? 'border-warning bg-warning/5' : 'border-success bg-success/5',
      )}
      data-testid="ai-impact"
    >
      <p className="font-medium">{lost > 0 ? t('impactLoss', { count: lost }) : t('impactNone')}</p>
      <p className="tabular text-sm text-ink-muted">
        {t('impactNumbers', {
          before: formatCount(i.panelCountBefore),
          after: formatCount(i.panelCountAfter),
          kwpBefore: formatKwp(i.kwpBefore),
          kwpAfter: formatKwp(i.kwpAfter),
        })}
      </p>
    </div>
  );
}

function ObstacleTable({
  items,
  onSelectFacet,
}: {
  items: RefinementObstacle[];
  onSelectFacet: (id: string) => void;
}) {
  const t = useTranslations('admin.ai');
  const tc = useTranslations('common');
  if (items.length === 0) return <p className="text-sm text-ink-muted">{t('noObstacles')}</p>;
  return (
    <div className="overflow-x-auto">
      <Table>
        <THead>
          <TR>
            <TH>{t('id')}</TH>
            <TH>{t('type')}</TH>
            <TH>{t('facet')}</TH>
            <TH numeric>{t('confidence')}</TH>
            <TH>{t('evidence')}</TH>
          </TR>
        </THead>
        <TBody>
          {items.map((o) => (
            <TR
              key={o.id}
              onClick={o.facetId ? () => onSelectFacet(o.facetId!) : undefined}
              className={o.facetId ? 'cursor-pointer hover:bg-ink/5' : undefined}
            >
              <TD className="font-mono">{o.id}</TD>
              <TD>{tc(`obstacleType.${o.type}`)}</TD>
              <TD className={o.facetId ? 'font-mono' : 'text-ink-muted'}>
                {o.facetId ?? t('outsideFacets')}
              </TD>
              <TD numeric>{percent(o.confidence)}</TD>
              <TD className="min-w-[16rem]">{o.evidence}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}

function FindingTable({
  items,
  onSelectFacet,
}: {
  items: FacetFinding[];
  onSelectFacet: (id: string) => void;
}) {
  const t = useTranslations('admin.ai');
  if (items.length === 0) return <p className="text-sm text-ink-muted">{t('noFindings')}</p>;
  return (
    <div className="overflow-x-auto">
      <Table>
        <THead>
          <TR>
            <TH>{t('facet')}</TH>
            <TH>{t('kind')}</TH>
            <TH numeric>{t('confidence')}</TH>
            <TH>{t('evidence')}</TH>
          </TR>
        </THead>
        <TBody>
          {items.map((f, i) => (
            <TR
              key={`${f.facetId}-${i}`}
              onClick={() => onSelectFacet(f.facetId)}
              className="cursor-pointer hover:bg-ink/5"
            >
              <TD className="font-mono">{f.facetId}</TD>
              <TD>{t(`findingKind.${f.kind}`)}</TD>
              <TD numeric>{percent(f.confidence)}</TD>
              <TD className="min-w-[16rem]">{f.evidence}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}

/** AI-2 (CC-7): the customer's photos; the ones the shown review used are marked. */
function CustomerPhotos({
  requestId,
  photos,
  seen,
}: {
  requestId: string;
  photos: RoofPhoto[];
  seen: readonly string[];
}) {
  const t = useTranslations('admin.ai.photos');
  const format = useFormatter();
  return (
    <Card title={t('title', { count: photos.length })}>
      {photos.length === 0 ? (
        <p className="text-sm text-ink-muted">{t('none')}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6" data-testid="ai-photos">
            {photos.map((p, i) => {
              const used = seen.includes(p.id);
              return (
                <li key={p.id} className="flex flex-col gap-1">
                  <a
                    href={photoUrl(requestId, p.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      'relative block aspect-[4/3] overflow-hidden rounded-panel border bg-ink/5',
                      used ? 'border-info ring-2 ring-info/40' : 'border-line',
                    )}
                    aria-label={t('open', { n: i + 1 })}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- authenticated API image, no optimiser */}
                    <img
                      src={photoUrl(requestId, p.id)}
                      alt={t('alt', { n: i + 1 })}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                    {used && (
                      <span className="absolute left-1 top-1 rounded bg-surface">
                        <Badge tone="info">{t('seen')}</Badge>
                      </span>
                    )}
                  </a>
                  <span className="tabular text-xs text-ink-muted">
                    {format.dateTime(new Date(p.createdAt), { dateStyle: 'short', timeStyle: 'short' })} ·{' '}
                    {p.widthPx}×{p.heightPx}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-ink-muted">
            {t('retention', {
              date: format.dateTime(new Date(photos[0]!.expiresAt), { dateStyle: 'medium' }),
            })}
          </p>
        </div>
      )}
    </Card>
  );
}

function RefinementView({
  r,
  source,
  selected,
  onSelect,
}: {
  r: RoofRefinement;
  source: RoofSource;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations('admin.ai');
  const format = useFormatter();
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' });
  const outdated = r.measurementId !== source.measurement.id;

  if (r.status === 'queued' || r.status === 'running') {
    return (
      <div role="status" className="flex items-center gap-3 border-l-2 border-info bg-info/5 px-5 py-4">
        <Spinner />
        <div>
          <p className="font-medium text-info">{t(`running.${r.status}`)}</p>
          <p className="text-sm text-ink-muted">{t('runningText')}</p>
        </div>
      </div>
    );
  }
  if (r.status === 'failed') {
    return (
      <div role="status" className="flex flex-col gap-1 border-l-2 border-danger bg-danger/5 px-5 py-4">
        <p className="font-medium text-danger">{t('failedTitle')}</p>
        <p>{r.error ?? t('failedText')}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        <div className="flex flex-col gap-3">
          <RoofMap
            measurement={source.measurement}
            layout={source.layout}
            selectedFacetId={selected}
            onSelectFacet={onSelect}
            suggestions={outdated ? [] : r.obstacles}
            layers={{ labels: true, edges: false, obstacles: true, panels: true }}
            className="h-[50vh] min-h-[320px] rounded-panel border border-line bg-surface p-4"
          />
          <p className="text-sm text-ink-muted">{t('mapHint')}</p>
        </div>
        <div className="flex flex-col gap-5">
          {outdated && (
            <p role="status" className="border-l-2 border-warning bg-warning/5 px-4 py-3 text-sm">
              {t('outdated')}
            </p>
          )}
          <div className="flex flex-col gap-2">
            <p className="text-lg leading-snug" data-testid="ai-summary">
              {r.summary}
            </p>
            <dl className="flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs text-ink-muted">
              <div className="flex gap-1">
                <dt>{t('confidence')}:</dt>
                <dd className="text-ink">{percent(r.confidence)}</dd>
              </div>
              <div className="flex gap-1">
                <dt>{t('model')}:</dt>
                <dd className="text-ink">{r.model}</dd>
              </div>
              {r.costUsd !== null && (
                <div className="flex gap-1">
                  <dt>{t('cost')}:</dt>
                  <dd className="text-ink">${formatNumber(r.costUsd, 2)}</dd>
                </div>
              )}
              {r.finishedAt && (
                <div className="flex gap-1">
                  <dt>{t('finished')}:</dt>
                  <dd className="text-ink">{date(r.finishedAt)}</dd>
                </div>
              )}
            </dl>
            {r.imagery && <p className="text-xs text-ink-muted">{t('imagery', { source: r.imagery })}</p>}
          </div>
          <Impact r={r} />
        </div>
      </div>
      <Card title={t('obstaclesTitle')}>
        <ObstacleTable items={r.obstacles} onSelectFacet={onSelect} />
      </Card>
      <Card title={t('findingsTitle')}>
        <FindingTable items={r.facetFindings} onSelectFacet={onSelect} />
      </Card>
    </div>
  );
}

export function AiRefinementTab({
  target,
  source,
  selected,
  onSelect,
}: {
  target: RefinementTarget;
  source: RoofSource;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations('admin.ai');
  const tc = useTranslations('common');
  const format = useFormatter();
  const query = useRefinements(target);
  const start = useStartRefinement(target);
  // customer photos belong to a request (AI-2); a building-step review has none
  const requestId = target.kind === 'request' ? target.id : null;
  const photos = useRoofPhotos(requestId);
  const [shownId, setShownId] = useState<string | null>(null);

  const items = query.data ?? [];
  const latest = items[0];
  const busy = latest?.status === 'queued' || latest?.status === 'running';
  const shown = items.find((r) => r.id === shownId) ?? latest;

  return (
    <div className="flex flex-col gap-6" data-testid="ai-tab">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex max-w-3xl flex-col gap-1">
          <h2 className="font-display text-3xl italic leading-none">{t('title')}</h2>
          <p className="text-ink-muted">{t('lead')}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Button onClick={() => start.mutate()} loading={start.isPending} disabled={busy}>
            {items.length > 0 ? t('startAgain') : t('start')}
          </Button>
          {start.isError && <StartError error={start.error} />}
        </div>
      </div>

      {query.isPending ? (
        <div className="flex justify-center py-12">
          <Spinner label={tc('states.loading')} />
        </div>
      ) : query.isError ? (
        <ErrorState
          title={t('loadError')}
          action={
            <Button size="sm" variant="secondary" onClick={() => void query.refetch()}>
              {tc('actions.retry')}
            </Button>
          }
        />
      ) : !shown ? (
        <EmptyState title={t('emptyTitle')} description={t('emptyText')} />
      ) : (
        <>
          <RefinementView r={shown} source={source} selected={selected} onSelect={onSelect} />
          {items.length > 1 && (
            <Card title={t('historyTitle')}>
              <ul className="flex flex-col divide-y divide-line">
                {items.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => setShownId(r.id)}
                      aria-current={r.id === shown.id}
                      className={cn(
                        'flex w-full flex-wrap items-center gap-3 py-2 text-left hover:bg-ink/5',
                        r.id === shown.id && 'font-medium',
                      )}
                    >
                      <Badge tone={STATUS_TONE[r.status]}>{t(`status.${r.status}`)}</Badge>
                      <span className="tabular text-sm">
                        {format.dateTime(new Date(r.createdAt), { dateStyle: 'medium', timeStyle: 'short' })}
                      </span>
                      <span className="text-sm text-ink-muted">
                        {t('historyCounts', {
                          obstacles: r.obstacles.length,
                          findings: r.facetFindings.length,
                        })}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      {requestId &&
        photos.data &&
        // FE-11.3: photos from the photo guide (CC-10) by side of the house, on the plan
        (hasCaptureInfo(photos.data) ? (
          <PhotosByWall
            requestId={requestId}
            photos={photos.data}
            measurement={source.measurement}
            seen={shown?.photoIds ?? []}
          />
        ) : (
          <CustomerPhotos requestId={requestId} photos={photos.data} seen={shown?.photoIds ?? []} />
        ))}
    </div>
  );
}

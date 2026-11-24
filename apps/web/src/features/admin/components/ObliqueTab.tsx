'use client';

// Roadmap A4 (CC-11): Maa- ja Ruumiamet oblique aerial photos of the request's house, by wall.
// Each house crop shows the LOD2 roof as the API drew it with the camera pose. When it does not sit
// on the house, the admin corrects it: pick a roof corner on the drawing, click where that corner
// really is in the photo, at least four times, save. The API fits the camera to the clicks.
import type { ObliquePhoto, ObliquePhotoList } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import { useMemo, useState, type MouseEvent } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import { cropUrl, useCorrectPose, useObliquePhotos, useRefreshOblique } from '../api/oblique';
import { compassOf } from '../photo-sides';
import { FacadePanel } from './FacadePanel';

const MIN_CLICKS = 4;
const MAX_CLICKS = 12;

type Click = { pointId: string; x: number; y: number };

const POSE_TONE: Record<string, BadgeTone> = {
  corners: 'warning',
  search: 'warning',
  edges: 'info',
  admin: 'success',
};

const dateEt = (iso: string) =>
  new Intl.DateTimeFormat('et-EE', { day: 'numeric', month: 'numeric', year: 'numeric' }).format(
    new Date(iso),
  );

export function ObliqueTab({ requestId }: { requestId: string }) {
  const t = useTranslations('admin.oblique');
  const list = useObliquePhotos(requestId);
  const refresh = useRefreshOblique(requestId);
  const toast = useToast();
  const [wall, setWall] = useState<string | null>(null);

  const search = () =>
    refresh.mutate(undefined, {
      onSuccess: () => toast(t('refreshQueued'), 'success'),
      onError: () => toast(t('refreshFailed'), 'error'),
    });
  const searchButton = (
    <Button
      variant="secondary"
      size="sm"
      className="shrink-0 whitespace-nowrap"
      onClick={search}
      loading={refresh.isPending}
    >
      {t('refresh')}
    </Button>
  );

  // CC-12: the facade reading sits on top: it uses these photos (and the customer's)
  const facade = <FacadePanel requestId={requestId} />;
  if (list.isPending) return <Spinner />;
  if (list.isError) return <ErrorState title={t('loadError')} />;
  const data = list.data;
  if (data.items.length === 0) {
    return (
      <div className="flex flex-col gap-6" data-testid="oblique-tab">
        {facade}
        <EmptyState title={t('emptyTitle')} description={t('emptyText')} action={searchButton} />
      </div>
    );
  }

  const shown = (p: ObliquePhoto) => wall === null || p.walls.some((w) => w.wallId === wall);
  const crops = data.items.filter((p) => p.crop && shown(p));
  const others = data.items.filter((p) => !p.crop && shown(p));

  return (
    <div className="flex flex-col gap-6" data-testid="oblique-tab">
      {facade}
      <Card title={t('title')} actions={searchButton}>
        <p className="text-sm text-ink-muted">
          {data.fetchedAt ? t('fetched', { date: dateEt(data.fetchedAt) }) : null} {t('staffOnly')}{' '}
          <a href={data.licenceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">
            {t('licence')}
          </a>
        </p>
        <WallFilter data={data} wall={wall} onWall={setWall} />
      </Card>

      {crops.length === 0 ? (
        <p className="text-sm text-ink-muted">{t('noCrops')}</p>
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          {crops.map((p) => (
            <CropCard key={p.id} requestId={requestId} photo={p} />
          ))}
        </div>
      )}

      {others.length > 0 && <OtherPhotos photos={others} />}
    </div>
  );
}

function WallFilter({
  data,
  wall,
  onWall,
}: {
  data: ObliquePhotoList;
  wall: string | null;
  onWall: (w: string | null) => void;
}) {
  const t = useTranslations('admin.oblique');
  const ts = useTranslations('admin.ai.photos.side');
  const chip = (key: string | null, label: string) => (
    <button
      key={key ?? 'all'}
      type="button"
      aria-pressed={wall === key}
      onClick={() => onWall(wall === key ? null : key)}
      className={cn(
        'rounded-full border px-3 py-1 text-sm',
        wall === key ? 'border-accent bg-accent/15 text-ink' : 'border-line text-ink-muted hover:text-ink',
      )}
    >
      {label}
    </button>
  );
  return (
    <div role="group" aria-label={t('wallFilter')} className="mt-4 flex flex-wrap gap-2">
      {chip(null, t('allWalls', { count: data.items.length }))}
      {data.walls.map((w) =>
        chip(
          w.id,
          t('wallChip', {
            id: w.id,
            side: ts(compassOf(w.facingDeg)),
            deg: Math.round(w.facingDeg),
            count: w.photoIds.length,
          }),
        ),
      )}
    </div>
  );
}

function PoseBadge({ photo }: { photo: ObliquePhoto }) {
  const t = useTranslations('admin.oblique');
  if (!photo.pose) return null;
  const { source, rmsPx, edgeDistancePx } = photo.pose;
  return (
    <Badge tone={POSE_TONE[source] ?? 'neutral'} data-testid="pose-badge">
      {source === 'admin'
        ? t('pose.admin', { rms: (rmsPx ?? 0).toLocaleString('et-EE', { maximumFractionDigits: 1 }) })
        : t(`pose.${source}`, {
            px: (edgeDistancePx ?? 0).toLocaleString('et-EE', { maximumFractionDigits: 1 }),
          })}
    </Badge>
  );
}

function CropCard({ requestId, photo }: { requestId: string; photo: ObliquePhoto }) {
  const t = useTranslations('admin.oblique');
  const toast = useToast();
  const correct = useCorrectPose(requestId, photo.id);
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [clicks, setClicks] = useState<Click[]>([]);
  const crop = photo.crop!;
  const outline = photo.outline;
  const byId = useMemo(() => new Map(outline?.points.map((p) => [p.id, p]) ?? []), [outline]);

  const stop = () => {
    setEditing(false);
    setPicked(null);
    setClicks([]);
  };

  /** Click on the photo in crop pixels (the SVG's viewBox), whatever size it is drawn at. */
  const toCrop = (e: MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const sx = r.width > 0 ? crop.widthPx / r.width : 1;
    const sy = r.height > 0 ? crop.heightPx / r.height : 1;
    return {
      x: Math.round((e.clientX - r.left) * sx * 10) / 10,
      y: Math.round((e.clientY - r.top) * sy * 10) / 10,
    };
  };

  const onPhotoClick = (e: MouseEvent<SVGSVGElement>) => {
    if (!editing || picked === null) return;
    const p = toCrop(e);
    setClicks((cs) =>
      [...cs.filter((c) => c.pointId !== picked), { pointId: picked, ...p }].slice(-MAX_CLICKS),
    );
    setPicked(null);
  };

  const save = () =>
    correct.mutate(clicks, {
      onSuccess: (updated) => {
        toast(
          t('saved', {
            rms: (updated.pose?.rmsPx ?? 0).toLocaleString('et-EE', { maximumFractionDigits: 1 }),
          }),
          'success',
        );
        stop();
      },
      onError: () => toast(t('saveFailed'), 'error'),
    });

  const stroke = photo.pose?.source === 'admin' ? '#16a34a' : '#ff3b30';
  const r = Math.max(4, crop.widthPx / 120);

  return (
    <Card data-testid="oblique-crop" data-photo-id={photo.id}>
      <figure className="flex flex-col gap-3">
        <div className="relative overflow-hidden rounded-md bg-soft">
          {/* eslint-disable-next-line @next/next/no-img-element -- authenticated API image */}
          <img
            src={cropUrl(requestId, photo.id)}
            width={crop.widthPx}
            height={crop.heightPx}
            alt={t('cropAlt', { date: photo.takenOn })}
            className="block h-auto w-full"
          />
          {outline && (
            <svg
              viewBox={`0 0 ${crop.widthPx} ${crop.heightPx}`}
              className={cn('absolute inset-0 h-full w-full', editing && picked && 'cursor-crosshair')}
              onClick={onPhotoClick}
              data-testid="oblique-outline"
              role={editing ? 'application' : undefined}
              aria-label={editing ? t('photoArea') : undefined}
            >
              {outline.rings.map((ring, i) => (
                <polygon
                  key={i}
                  points={ring.map(([x, y]) => `${x},${y}`).join(' ')}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={r / 2}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {clicks.map((c) => {
                const from = byId.get(c.pointId);
                return from ? (
                  <g key={c.pointId} data-click={c.pointId}>
                    <line x1={from.x} y1={from.y} x2={c.x} y2={c.y} stroke="#2563eb" strokeWidth={r / 3} />
                    <circle cx={c.x} cy={c.y} r={r * 0.8} fill="#2563eb" />
                  </g>
                ) : null;
              })}
              {editing &&
                outline.points.map((p) => (
                  <circle
                    key={p.id}
                    cx={p.x}
                    cy={p.y}
                    r={r}
                    data-point-id={p.id}
                    role="button"
                    aria-label={t('corner', { id: p.id })}
                    aria-pressed={picked === p.id}
                    fill={
                      picked === p.id
                        ? '#facc15'
                        : clicks.some((c) => c.pointId === p.id)
                          ? '#93c5fd'
                          : '#ffffff'
                    }
                    stroke="#111827"
                    strokeWidth={r / 4}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPicked(p.id);
                    }}
                  />
                ))}
            </svg>
          )}
        </div>
        <figcaption className="flex flex-col gap-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span>{photo.credit}</span>
            <PoseBadge photo={photo} />
          </div>
          <p className="text-ink-muted">
            {t('looks', {
              toward: t(`toward.${compassOf(photo.viewAzimuthDeg)}`),
              deg: Math.round(photo.viewAzimuthDeg) % 360,
            })}
            {' · '}
            {t('walls', { walls: photo.walls.map((w) => w.wallId).join(', ') })}
          </p>
        </figcaption>
      </figure>

      {outline && !editing && (
        <div className="mt-3">
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
            {t('correct')}
          </Button>
        </div>
      )}
      {editing && (
        <div className="mt-3 flex flex-col gap-3 border-t border-line pt-3" data-testid="pose-editor">
          <p className="text-sm">{picked ? t('stepClick', { id: picked }) : t('stepPick')}</p>
          <p className="text-sm text-ink-muted" aria-live="polite">
            {t('clickCount', { count: clicks.length, min: MIN_CLICKS })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={save}
              disabled={clicks.length < MIN_CLICKS}
              loading={correct.isPending}
            >
              {t('save')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setClicks((cs) => cs.slice(0, -1))}
              disabled={clicks.length === 0}
            >
              {t('undo')}
            </Button>
            <Button variant="ghost" size="sm" onClick={stop}>
              {t('cancel')}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function OtherPhotos({ photos }: { photos: ObliquePhoto[] }) {
  const t = useTranslations('admin.oblique');
  return (
    <Card title={t('othersTitle', { count: photos.length })}>
      <ul className="flex flex-col gap-2 text-sm" data-testid="oblique-others">
        {photos.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{p.credit}</span>
            <span className="text-ink-muted">
              {p.walls.map((w) => (w.rank === 0 ? t('bestFor', { wall: w.wallId }) : w.wallId)).join(', ')}
            </span>
            {p.walls.some((w) => w.warnings.includes('OLDER_THAN_MODEL')) && (
              <Badge tone="warning">{t('olderThanModel')}</Badge>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

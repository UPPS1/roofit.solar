'use client';

// FE-11.3 (CC-10): the customer's photos by side of the house. The plan shows the walls the photo guide
// tied photos to and where the phone stood; pressing a wall (or a side in the list) shows its photos.
// Each photo says how its side was decided (guide spot, phone, customer) and what the phone flagged.
import type { RoofMeasurement, RoofPhoto } from '@roofit/contracts';
import { useFormatter, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { bbox, measurementProjection, outerRing, type XY } from '@/components/roof/plan-geometry';
import { cn } from '@/lib/cn';
import { photoUrl } from '../api/photos';
import {
  cameraOf,
  COMPASS,
  photoSides,
  type NumberedPhoto,
  type PhotoSide,
  type SideKey,
} from '../photo-sides';

const SOURCE_TONE = { device: 'success', guide: 'info', customer: 'neutral' } as const satisfies Record<
  string,
  BadgeTone
>;

/** Cameras further than this from the house are left off the plan (a GPS jump), not the list. */
const MAX_CAMERA_DISTANCE_M = 60;

const toSvg = ([x, y]: XY): XY => [x, -y];

function PhotoPlan({
  measurement,
  sides,
  selected,
  onSelect,
}: {
  measurement: RoofMeasurement;
  sides: readonly PhotoSide[];
  selected: SideKey | null;
  onSelect: (key: SideKey) => void;
}) {
  const t = useTranslations('admin.ai.photos');
  const tm = useTranslations('admin.map');

  const geo = useMemo(() => {
    const project = measurementProjection(measurement);
    const footprint = outerRing(measurement.building.footprint).map(project);
    const fb = bbox(footprint);
    const centre: XY = [(fb.minX + fb.maxX) / 2, (fb.minY + fb.maxY) / 2];
    const walls = sides.flatMap((s) =>
      s.walls.map((w, i) => ({ side: s, key: `${s.key}-${i}`, pts: w.coordinates.map(project) })),
    );
    const cameras = sides.flatMap((s) =>
      s.photos.flatMap(({ photo, n }) => {
        const cam = cameraOf(photo.capture);
        if (!cam) return [];
        const at = project(cam.position);
        if (Math.hypot(at[0] - centre[0], at[1] - centre[1]) > MAX_CAMERA_DISTANCE_M) return [];
        return [{ side: s.key, n, at, headingDeg: cam.headingDeg }];
      }),
    );
    const b = bbox([...footprint, ...walls.flatMap((w) => w.pts), ...cameras.map((c) => c.at)]);
    const size = Math.max(b.maxX - b.minX, b.maxY - b.minY, 4);
    const pad = size * 0.12;
    const viewBox = [b.minX - pad, -b.maxY - pad, b.maxX - b.minX + 2 * pad, b.maxY - b.minY + 2 * pad];
    // one label per side, off the middle of its walls in the direction the side faces
    const labels = sides.flatMap((s) => {
      const i = COMPASS.indexOf(s.key as (typeof COMPASS)[number]);
      const pts = walls.filter((w) => w.side === s).flatMap((w) => w.pts);
      if (i < 0 || pts.length === 0) return [];
      const a = (i * 45 * Math.PI) / 180;
      const mid: XY = [
        pts.reduce((sum, p) => sum + p[0], 0) / pts.length,
        pts.reduce((sum, p) => sum + p[1], 0) / pts.length,
      ];
      const off = size * 0.07;
      return [{ side: s, at: [mid[0] + Math.sin(a) * off, mid[1] + Math.cos(a) * off] as XY }];
    });
    return { footprint, walls, cameras, labels, viewBox, size };
  }, [measurement, sides]);

  const unit = geo.size / 40;
  const tone = (key: SideKey) => (key === selected ? 'accent' : 'info');

  return (
    <div className="relative" data-testid="photo-plan">
      <svg viewBox={geo.viewBox.join(' ')} className="h-auto w-full" role="img" aria-label={t('planLabel')}>
        <polygon
          points={geo.footprint.map((p) => toSvg(p).join(',')).join(' ')}
          fill="rgb(var(--ink) / 0.06)"
          stroke="rgb(var(--ink) / 0.45)"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
        {geo.cameras.map((c) => {
          const [x, y] = toSvg(c.at);
          const h = c.headingDeg;
          const len = unit * 4.5;
          return (
            <g key={`cam-${c.n}`} data-camera={c.n} className="pointer-events-none">
              {h !== undefined && (
                <line
                  x1={x}
                  y1={y}
                  x2={x + Math.sin((h * Math.PI) / 180) * len}
                  y2={y - Math.cos((h * Math.PI) / 180) * len}
                  stroke={`rgb(var(--${tone(c.side)}))`}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              <circle cx={x} cy={y} r={unit * 0.9} fill={`rgb(var(--${tone(c.side)}))`} />
              <text
                x={x}
                y={y}
                fontSize={unit * 1.1}
                textAnchor="middle"
                dominantBaseline="central"
                className="fill-surface font-mono font-semibold"
              >
                {c.n}
              </text>
            </g>
          );
        })}
        {geo.walls.map((w) => (
          <g
            key={w.key}
            role="button"
            tabIndex={0}
            data-wall-side={w.side.key}
            aria-label={t('wallLabel', { side: t(`side.${w.side.key}`), count: w.side.photos.length })}
            aria-pressed={selected === w.side.key}
            onClick={() => onSelect(w.side.key)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(w.side.key);
              }
            }}
            className="cursor-pointer outline-none [&:focus-visible>polyline:first-child]:[stroke:rgb(var(--ink))]"
          >
            <polyline
              points={w.pts.map((p) => toSvg(p).join(',')).join(' ')}
              fill="none"
              stroke={`rgb(var(--${tone(w.side.key)}))`}
              strokeWidth={selected === w.side.key ? 6 : 4}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            <polyline
              points={w.pts.map((p) => toSvg(p).join(',')).join(' ')}
              fill="none"
              stroke="transparent"
              strokeWidth={16}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ))}
        {geo.labels.map(({ side, at }) => {
          const [x, y] = toSvg(at);
          return (
            <text
              key={`label-${side.key}`}
              x={x}
              y={y}
              fontSize={unit * 1.2}
              textAnchor="middle"
              dominantBaseline="central"
              className={cn(
                'pointer-events-none font-mono font-semibold',
                side.key === selected ? 'fill-accent' : 'fill-info',
              )}
              stroke="rgb(var(--paper))"
              strokeWidth={unit * 0.2}
              paintOrder="stroke"
            >
              {`${t(`short.${side.key}`)} · ${side.photos.length}`}
            </text>
          );
        })}
      </svg>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-1 top-1 flex flex-col items-center font-mono text-xs text-ink"
      >
        <svg width="12" height="16" viewBox="0 0 12 16">
          <path d="M6 0 L12 16 L6 12 L0 16 Z" fill="currentColor" />
        </svg>
        {tm('north')}
      </span>
    </div>
  );
}

function PhotoTile({
  requestId,
  item: { photo, n },
  seen,
}: {
  requestId: string;
  item: NumberedPhoto;
  seen: boolean;
}) {
  const t = useTranslations('admin.ai.photos');
  const format = useFormatter();
  const c = photo.capture;
  return (
    <li className="flex flex-col gap-1.5" data-photo={n}>
      <a
        href={photoUrl(requestId, photo.id)}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          'relative block aspect-[4/3] overflow-hidden rounded-panel border bg-ink/5',
          seen ? 'border-info ring-2 ring-info/40' : 'border-line',
        )}
        aria-label={t('open', { n })}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- authenticated API image, no optimiser */}
        <img
          src={photoUrl(requestId, photo.id)}
          alt={t('alt', { n })}
          loading="lazy"
          className="h-full w-full object-cover"
        />
        <span className="absolute left-1 top-1 rounded bg-surface px-1.5 font-mono text-xs font-semibold">
          {n}
        </span>
        {seen && (
          <span className="absolute right-1 top-1 rounded bg-surface">
            <Badge tone="info">{t('seen')}</Badge>
          </span>
        )}
      </a>
      {c && (
        <div className="flex flex-wrap gap-1">
          <Badge>
            {t(`kind.${c.kind}`)}
            {c.spotId ? ` · ${c.spotId}` : ''}
          </Badge>
          {c.sideSource && <Badge tone={SOURCE_TONE[c.sideSource]}>{t(`source.${c.sideSource}`)}</Badge>}
          {(c.qualityWarnings ?? []).map((w) => (
            <Badge key={w} tone="warning">
              {t(`warning.${w}`)}
            </Badge>
          ))}
        </div>
      )}
      <span className="tabular text-xs text-ink-muted">
        {format.dateTime(new Date(photo.createdAt), { dateStyle: 'short', timeStyle: 'short' })} ·{' '}
        {photo.widthPx}×{photo.heightPx}
      </span>
    </li>
  );
}

/** The photo card when at least one photo came through the photo guide. */
export function PhotosByWall({
  requestId,
  photos,
  measurement,
  seen,
}: {
  requestId: string;
  photos: RoofPhoto[];
  /** The plan is drawn when the measurement has a building footprint. */
  measurement: RoofMeasurement | null;
  seen: readonly string[];
}) {
  const t = useTranslations('admin.ai.photos');
  const format = useFormatter();
  const sides = useMemo(() => photoSides(photos), [photos]);
  const [selected, setSelected] = useState<SideKey | null>(null);
  const shown = selected ? sides.filter((s) => s.key === selected) : sides;
  const withPlan = measurement !== null && outerRing(measurement.building.footprint).length > 2;
  const toggle = (key: SideKey) => setSelected((cur) => (cur === key ? null : key));

  return (
    <Card title={t('title', { count: photos.length })} data-testid="photo-sides">
      <div className={cn('grid gap-5', withPlan && 'lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]')}>
        {withPlan && (
          <div className="flex flex-col gap-2">
            <PhotoPlan measurement={measurement} sides={sides} selected={selected} onSelect={toggle} />
            <p className="text-xs text-ink-muted">{t('planHint')}</p>
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('filterLabel')}>
            <button
              type="button"
              aria-pressed={selected === null}
              onClick={() => setSelected(null)}
              className={cn(
                'rounded-full border px-3 py-1 text-sm',
                selected === null ? 'border-accent bg-accent/15 font-semibold' : 'border-line hover:bg-ink/5',
              )}
            >
              {t('all', { count: photos.length })}
            </button>
            {sides.map((s) => (
              <button
                key={s.key}
                type="button"
                aria-pressed={selected === s.key}
                onClick={() => toggle(s.key)}
                className={cn(
                  'rounded-full border px-3 py-1 text-sm',
                  selected === s.key
                    ? 'border-accent bg-accent/15 font-semibold'
                    : 'border-line hover:bg-ink/5',
                )}
              >
                {t('sideCount', { side: t(`side.${s.key}`), count: s.photos.length })}
              </button>
            ))}
          </div>
          {shown.map((s) => (
            <section key={s.key} className="flex flex-col gap-2" data-side={s.key}>
              <h4 className="text-sm font-semibold">{t(`side.${s.key}`)}</h4>
              {s.key === 'unknown' && <p className="text-xs text-ink-muted">{t('noInfo')}</p>}
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {s.photos.map((item) => (
                  <PhotoTile
                    key={item.photo.id}
                    requestId={requestId}
                    item={item}
                    seen={seen.includes(item.photo.id)}
                  />
                ))}
              </ul>
            </section>
          ))}
          <p className="text-xs text-ink-muted">
            {t('retention', {
              date: format.dateTime(new Date(photos[0]!.expiresAt), { dateStyle: 'medium' }),
            })}
          </p>
        </div>
      </div>
    </Card>
  );
}

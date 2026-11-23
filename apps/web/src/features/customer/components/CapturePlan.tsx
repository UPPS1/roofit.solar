'use client';

// FE-11.2: the house from above with the numbered capture spots (roadmap D2). North is up. Each spot
// has an arrow where the camera should look; the phone's own position and heading are drawn when
// the customer allowed location and compass.
import { useTranslations } from 'next-intl';
import type { CaptureSpot } from '../capture/spots';
import type { PlanFrame, PlanXY, Wall } from '../capture/walls';
import type { DeviceReading } from '../capture/side';

const PAD_M = 3;

function unit(deg: number, k: number): PlanXY {
  return { x: Math.sin((deg * Math.PI) / 180) * k, y: Math.cos((deg * Math.PI) / 180) * k };
}

export function CapturePlan({
  walls,
  spots,
  frame,
  activeId,
  doneIds,
  reading,
  onSelect,
}: {
  walls: Wall[];
  spots: CaptureSpot[];
  frame: PlanFrame;
  activeId: string | undefined;
  doneIds: ReadonlySet<string>;
  reading: DeviceReading;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations('customer.photoGuide');
  const me = reading.position && (reading.accuracyM ?? 0) < 50 ? frame.toPlan(reading.position) : null;

  const pts: PlanXY[] = [...walls.flatMap((w) => [w.a, w.b]), ...spots.map((s) => s.position)];
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs) - PAD_M;
  const maxX = Math.max(...xs) + PAD_M;
  const minY = Math.min(...ys) - PAD_M;
  const maxY = Math.max(...ys) + PAD_M;
  const span = Math.max(maxX - minX, maxY - minY);
  const r = span * 0.028; // marker radius in plan metres
  // SVG y grows down: draw at (x, -y) so north is up
  const P = (p: PlanXY) => `${p.x.toFixed(2)},${(-p.y).toFixed(2)}`;
  const outline = walls.map((w) => P(w.a)).join(' ');

  return (
    <svg
      viewBox={`${minX.toFixed(2)} ${(-maxY).toFixed(2)} ${(maxX - minX).toFixed(2)} ${(maxY - minY).toFixed(2)}`}
      className="h-auto max-h-[60vh] w-full touch-manipulation rounded-panel border border-line bg-paper"
      role="img"
      aria-label={t('planLabel')}
      data-testid="capture-plan"
    >
      <polygon
        points={outline}
        className="fill-ink/10 stroke-ink"
        strokeWidth={r * 0.18}
        strokeLinejoin="round"
      />

      {spots.map((s) => {
        const active = s.id === activeId;
        const done = doneIds.has(s.id);
        const tip = {
          x: s.position.x + unit(s.headingDeg, r * 2.6).x,
          y: s.position.y + unit(s.headingDeg, r * 2.6).y,
        };
        return (
          <g
            key={s.id}
            role="button"
            tabIndex={0}
            aria-label={t('select', { order: s.order })}
            aria-pressed={active}
            onClick={() => onSelect(s.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(s.id);
              }
            }}
            className="cursor-pointer focus:outline-none"
            data-testid={`spot-${s.id}`}
          >
            <line
              x1={s.position.x}
              y1={-s.position.y}
              x2={tip.x}
              y2={-tip.y}
              className={active ? 'stroke-accent' : 'stroke-ink-muted'}
              strokeWidth={r * 0.35}
              strokeLinecap="round"
            />
            <circle
              cx={s.position.x}
              cy={-s.position.y}
              r={active ? r * 1.25 : r}
              className={done ? 'fill-success' : active ? 'fill-accent' : 'fill-surface stroke-ink'}
              strokeWidth={r * 0.15}
            />
            <text
              x={s.position.x}
              y={-s.position.y}
              dy="0.35em"
              textAnchor="middle"
              fontSize={r * 1.2}
              fontWeight={700}
              className={done || active ? 'fill-paper' : 'fill-ink'}
              pointerEvents="none"
            >
              {done ? '✓' : s.order}
            </text>
          </g>
        );
      })}

      {me && (
        <g data-testid="plan-me" aria-label={t('you')}>
          {reading.headingDeg !== undefined && (
            <polygon
              points={[
                me,
                {
                  x: me.x + unit(reading.headingDeg - 30, r * 4).x,
                  y: me.y + unit(reading.headingDeg - 30, r * 4).y,
                },
                {
                  x: me.x + unit(reading.headingDeg + 30, r * 4).x,
                  y: me.y + unit(reading.headingDeg + 30, r * 4).y,
                },
              ]
                .map(P)
                .join(' ')}
              className="fill-accent/25"
            />
          )}
          <circle
            cx={me.x}
            cy={-me.y}
            r={r * 0.7}
            className="fill-accent stroke-paper"
            strokeWidth={r * 0.2}
          />
        </g>
      )}

      {/* north arrow, top right */}
      <g
        transform={`translate(${(maxX - r * 2).toFixed(2)} ${(-maxY + r * 2.5).toFixed(2)})`}
        aria-hidden="true"
      >
        <path
          d={`M0 ${-r * 1.6} L${r * 0.7} ${r * 0.6} L0 ${r * 0.2} L${-r * 0.7} ${r * 0.6} Z`}
          className="fill-ink"
        />
        <text y={r * 1.9} textAnchor="middle" fontSize={r} className="fill-ink">
          {t('north')}
        </text>
      </g>
    </svg>
  );
}

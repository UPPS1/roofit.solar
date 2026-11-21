'use client';

import type { EdgeType } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import { EDGE_ORDER, EDGE_STYLE } from '@/components/roof/plan-geometry';

/** Short sample of an edge's line style (same colour and dash as on the map). */
export function EdgeSwatch({ type }: { type: EdgeType }) {
  const s = EDGE_STYLE[type];
  return (
    <svg width="28" height="8" aria-hidden="true" className="shrink-0">
      <line
        x1="2"
        y1="4"
        x2="26"
        y2="4"
        stroke={`rgb(var(--${s.token}))`}
        strokeWidth={s.width}
        strokeDasharray={s.dash}
        strokeLinecap="round"
      />
    </svg>
  );
}

export function EdgeLegend({
  title,
  lengths,
}: {
  title: string;
  lengths?: Partial<Record<EdgeType, string>>;
}) {
  const tc = useTranslations('common');
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-mono text-xs tracking-label text-ink-muted">{title}</h3>
      <ul className="flex flex-col gap-1.5 text-sm" data-testid="edge-legend">
        {EDGE_ORDER.map((type) => (
          <li key={type} className="flex items-center gap-3">
            <EdgeSwatch type={type} />
            <span className="flex-1">{tc(`edgeType.${type}`)}</span>
            {lengths?.[type] && <span className="tabular text-ink-muted">{lengths[type]}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

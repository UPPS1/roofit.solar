'use client';

import type { EdgeType, PanelLayout, RoofMeasurement } from '@roofit/contracts';
import { useMemo } from 'react';

// Plan-view preview for /dev/ui only. The real roof map (FE-6.2) and 3D view (FE-6) replace it.
const EDGE_STYLE: Record<EdgeType, { stroke: string; width: number; dash?: string }> = {
  ridge: { stroke: 'rgb(var(--ink))', width: 2.2 },
  hip: { stroke: 'rgb(var(--ink))', width: 1.6, dash: '1 3' },
  valley: { stroke: 'rgb(var(--info))', width: 2 },
  eave: { stroke: 'rgb(var(--accent))', width: 2.6 },
  rake: { stroke: 'rgb(var(--ink))', width: 1.4, dash: '6 4' },
  wall: { stroke: 'rgb(var(--danger))', width: 1.6, dash: '8 3 2 3' },
};

export function RoofPlanPreview({
  measurement,
  layout,
  selectedFacetId,
  onSelectFacet,
  showPanels,
  showEdges,
}: {
  measurement: RoofMeasurement;
  layout: PanelLayout | null;
  selectedFacetId: string | null;
  onSelectFacet: (id: string) => void;
  showPanels: boolean;
  showEdges: boolean;
}) {
  const geo = useMemo(() => {
    const ring0 = measurement.building.footprint.coordinates[0]!;
    const lat0 = ring0[0]![1]!;
    const lon0 = ring0[0]![0]!;
    const k = 111_320;
    const cos = Math.cos((lat0 * Math.PI) / 180);
    const project = (p: readonly number[]): [number, number] => [
      (p[0]! - lon0) * k * cos,
      -(p[1]! - lat0) * k,
    ];
    const all = measurement.facets.flatMap((f) => f.polygon.coordinates[0]!.map(project));
    const xs = all.map((p) => p[0]);
    const ys = all.map((p) => p[1]);
    const pad = 2;
    const box = [
      Math.min(...xs) - pad,
      Math.min(...ys) - pad,
      Math.max(...xs) - Math.min(...xs) + 2 * pad,
      Math.max(...ys) - Math.min(...ys) + 2 * pad,
    ];
    const path = (ring: readonly (readonly number[])[]) =>
      ring
        .map(project)
        .map((p) => p.join(','))
        .join(' ');
    return { box, path, project };
  }, [measurement]);

  return (
    <svg viewBox={geo.box.join(' ')} className="h-full w-full" role="img" aria-label="Katuse plaan">
      {measurement.facets.map((f) => {
        const selected = f.id === selectedFacetId;
        const flat = f.orientation === 'FLAT';
        return (
          <polygon
            key={f.id}
            points={geo.path(f.polygon.coordinates[0]!)}
            onClick={() => onSelectFacet(f.id)}
            className="cursor-pointer transition-[fill]"
            fill={
              selected
                ? 'rgb(var(--accent) / 0.55)'
                : flat
                  ? 'rgb(var(--line))'
                  : 'rgb(var(--graphite) / 0.22)'
            }
            stroke="rgb(var(--ink) / 0.5)"
            strokeWidth={0.15}
          >
            <title>{f.id}</title>
          </polygon>
        );
      })}
      {showPanels &&
        layout?.panels.map((p) => (
          <polygon
            key={p.id}
            points={geo.path(p.polygon.coordinates[0]!)}
            fill="rgb(var(--graphite) / 0.85)"
            stroke="rgb(var(--paper))"
            strokeWidth={0.06}
            pointerEvents="none"
          />
        ))}
      {showEdges &&
        measurement.edges.map((e) => {
          const [a, b] = [geo.project(e.line.coordinates[0]!), geo.project(e.line.coordinates[1]!)];
          const s = EDGE_STYLE[e.type];
          return (
            <line
              key={e.id}
              x1={a[0]}
              y1={a[1]}
              x2={b[0]}
              y2={b[1]}
              stroke={s.stroke}
              strokeWidth={s.width / 10}
              strokeDasharray={s.dash
                ?.split(' ')
                .map((n) => Number(n) / 10)
                .join(' ')}
              strokeLinecap="round"
              pointerEvents="none"
            />
          );
        })}
    </svg>
  );
}

export const EDGE_LEGEND = EDGE_STYLE;

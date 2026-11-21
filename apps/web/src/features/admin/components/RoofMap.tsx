'use client';

// Roof plan (FE-6.2): facets with IDs, edges by type (colour + line pattern), obstacles, panels.
// North is up. Hover shows lengths/areas; click or Enter on a facet selects it (shared with the tables).
import type { GeoJsonPolygon, ObstacleType, PanelLayout, RoofMeasurement } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import { useId, useMemo, useRef, useState, type MouseEvent } from 'react';
import { cn } from '@/lib/cn';
import { formatAngle, formatArea, formatLength } from '@/lib/format';
import {
  bbox,
  centroid,
  EDGE_STYLE,
  measurementProjection,
  outerRing,
  type XY,
} from '@/components/roof/plan-geometry';

export interface RoofMapLayers {
  labels: boolean;
  edges: boolean;
  obstacles: boolean;
  panels: boolean;
}

export const DEFAULT_LAYERS: RoofMapLayers = { labels: true, edges: true, obstacles: true, panels: true };

/** An obstacle the AI agent suggests (AI-1): drawn dashed with its id, not part of the measurement. */
export interface SuggestedObstacle {
  id: string;
  type: ObstacleType;
  polygon: GeoJsonPolygon;
}
const NO_SUGGESTIONS: readonly SuggestedObstacle[] = [];

interface Tip {
  text: string;
  x: number;
  y: number;
}

const toSvg = ([x, y]: XY): XY => [x, -y];
const points = (pts: readonly XY[]) => pts.map((p) => toSvg(p).join(',')).join(' ');

export function RoofMap({
  measurement,
  layout,
  selectedFacetId,
  onSelectFacet,
  layers = DEFAULT_LAYERS,
  suggestions = NO_SUGGESTIONS,
  className,
}: {
  measurement: RoofMeasurement;
  layout?: PanelLayout | null;
  selectedFacetId: string | null;
  onSelectFacet: (id: string) => void;
  layers?: RoofMapLayers;
  suggestions?: readonly SuggestedObstacle[];
  className?: string;
}) {
  const t = useTranslations('admin.map');
  const tc = useTranslations('common');
  const hatchId = `${useId()}-hatch`;
  const boxRef = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [hoverFacet, setHoverFacet] = useState<string | null>(null);

  const geo = useMemo(() => {
    const project = measurementProjection(measurement);
    const facets = measurement.facets.map((f) => {
      const ring = outerRing(f.polygon).map(project);
      return { facet: f, ring, center: centroid(ring) };
    });
    const suggested = suggestions.map((o) => {
      const ring = outerRing(o.polygon).map(project);
      return { obstacle: o, ring, center: centroid(ring) };
    });
    const all = [
      ...facets.flatMap((f) => f.ring),
      ...outerRing(measurement.building.footprint).map(project),
      ...suggested.flatMap((o) => o.ring),
    ];
    const b = bbox(all);
    const size = Math.max(b.maxX - b.minX, b.maxY - b.minY, 4);
    const pad = size * 0.06;
    const viewBox = [b.minX - pad, -b.maxY - pad, b.maxX - b.minX + 2 * pad, b.maxY - b.minY + 2 * pad];
    const edges = measurement.edges.map((e) => ({ edge: e, pts: e.line.coordinates.map(project) }));
    const obstacles = measurement.obstacles.map((o) => ({
      obstacle: o,
      ring: outerRing(o.polygon).map(project),
    }));
    const panels = (layout?.panels ?? []).map((p) => ({ id: p.id, ring: outerRing(p.polygon).map(project) }));
    return {
      facets,
      edges,
      obstacles,
      panels,
      suggested,
      viewBox,
      labelSize: Math.min(Math.max(size / 28, 0.35), 1.2),
    };
  }, [measurement, layout, suggestions]);

  function showTip(e: MouseEvent, text: string) {
    const r = boxRef.current?.getBoundingClientRect();
    if (r) setTip({ text, x: e.clientX - r.left, y: e.clientY - r.top });
  }

  const facetTip = (id: string) => {
    const f = measurement.facets.find((x) => x.id === id)!;
    return t('facetTip', { id, area: formatArea(f.areaSlopedM2), pitch: formatAngle(f.pitchDeg) });
  };

  return (
    <div ref={boxRef} className={cn('relative', className)} onMouseLeave={() => setTip(null)}>
      <svg
        viewBox={geo.viewBox.join(' ')}
        className="h-full w-full"
        role="group"
        aria-label={t('label')}
        data-testid="roof-map"
      >
        <defs>
          <pattern
            id={hatchId}
            width="0.4"
            height="0.4"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="0.4" stroke="rgb(var(--danger))" strokeWidth="0.12" />
          </pattern>
        </defs>

        {geo.facets.map(({ facet: f, ring }) => {
          const selected = f.id === selectedFacetId;
          const hovered = f.id === hoverFacet;
          return (
            <polygon
              key={f.id}
              points={points(ring)}
              data-facet-id={f.id}
              role="button"
              tabIndex={0}
              aria-pressed={selected}
              aria-label={facetTip(f.id)}
              onClick={() => onSelectFacet(f.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectFacet(f.id);
                }
              }}
              onMouseEnter={() => setHoverFacet(f.id)}
              onMouseMove={(e) => showTip(e, facetTip(f.id))}
              onMouseLeave={() => {
                setHoverFacet(null);
                setTip(null);
              }}
              className="cursor-pointer outline-none transition-[fill] focus-visible:[stroke:rgb(var(--accent))]"
              fill={
                selected
                  ? 'rgb(var(--accent) / 0.5)'
                  : hovered
                    ? 'rgb(var(--accent) / 0.22)'
                    : f.orientation === 'FLAT'
                      ? 'rgb(var(--line) / 0.9)'
                      : 'rgb(var(--graphite) / 0.16)'
              }
              stroke="rgb(var(--ink) / 0.35)"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}

        {layers.panels &&
          geo.panels.map((p) => (
            <polygon
              key={p.id}
              points={points(p.ring)}
              fill="rgb(var(--graphite) / 0.82)"
              stroke="rgb(var(--paper))"
              strokeWidth={0.6}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          ))}

        {layers.obstacles &&
          geo.obstacles.map(({ obstacle: o, ring }) => (
            <polygon
              key={o.id}
              points={points(ring)}
              fill={`url(#${hatchId})`}
              stroke="rgb(var(--danger))"
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
              onMouseMove={(e) => showTip(e, tc(`obstacleType.${o.type}`))}
              onMouseLeave={() => setTip(null)}
              data-testid="roof-obstacle"
            />
          ))}

        {layers.edges &&
          geo.edges.map(({ edge: e, pts }) => {
            const s = EDGE_STYLE[e.type];
            const d = pts.map(toSvg);
            const tipText = t('edgeTip', { type: tc(`edgeType.${e.type}`), length: formatLength(e.lengthM) });
            return (
              <g key={e.id} data-edge-type={e.type}>
                <polyline
                  points={d.map((p) => p.join(',')).join(' ')}
                  fill="none"
                  stroke={`rgb(var(--${s.token}))`}
                  strokeWidth={s.width}
                  strokeDasharray={s.dash}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
                {/* Wide invisible twin so thin lines are easy to hover. */}
                <polyline
                  points={d.map((p) => p.join(',')).join(' ')}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={12}
                  vectorEffect="non-scaling-stroke"
                  onMouseMove={(ev) => showTip(ev, tipText)}
                  onMouseLeave={() => setTip(null)}
                />
              </g>
            );
          })}

        {geo.suggested.map(({ obstacle: o, ring, center }) => {
          const [x, y] = toSvg(center);
          const text = `${o.id} · ${tc(`obstacleType.${o.type}`)}`;
          return (
            <g key={o.id} data-testid="roof-suggestion">
              <polygon
                points={points(ring)}
                fill="rgb(var(--info) / 0.15)"
                stroke="rgb(var(--info))"
                strokeWidth={2}
                strokeDasharray="5 3"
                vectorEffect="non-scaling-stroke"
                onMouseMove={(e) => showTip(e, text)}
                onMouseLeave={() => setTip(null)}
              />
              <text
                x={x}
                y={y}
                fontSize={geo.labelSize * 0.7}
                textAnchor="middle"
                dominantBaseline="central"
                className="pointer-events-none fill-info font-mono font-medium"
                stroke="rgb(var(--paper))"
                strokeWidth={geo.labelSize * 0.14}
                paintOrder="stroke"
              >
                {o.id}
              </text>
            </g>
          );
        })}

        {layers.labels &&
          geo.facets.map(({ facet: f, center }) => {
            const [x, y] = toSvg(center);
            return (
              <text
                key={f.id}
                x={x}
                y={y}
                fontSize={geo.labelSize}
                textAnchor="middle"
                dominantBaseline="central"
                className="pointer-events-none fill-ink font-mono font-medium"
                stroke="rgb(var(--paper))"
                strokeWidth={geo.labelSize * 0.18}
                paintOrder="stroke"
              >
                {f.id}
              </text>
            );
          })}
      </svg>

      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-3 flex flex-col items-center font-mono text-xs text-ink"
      >
        <svg width="12" height="16" viewBox="0 0 12 16">
          <path d="M6 0 L12 16 L6 12 L0 16 Z" fill="currentColor" />
        </svg>
        {t('north')}
      </span>

      {tip && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 whitespace-nowrap rounded border border-ink/80 bg-surface px-2 py-1 font-mono text-xs shadow-sm"
          style={{ left: tip.x + 12, top: tip.y + 12 }}
        >
          {tip.text}
        </div>
      )}
    </div>
  );
}

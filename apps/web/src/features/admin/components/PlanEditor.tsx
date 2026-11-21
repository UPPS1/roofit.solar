'use client';

// Correction mode plan editor (FE-10.1): top view in the local metric plane (north up). Facets are
// selectable, the footprint (wall line) is dashed, and the selected facet's vertices are handles that can be
// dragged; while dragging they snap to other vertices and edges. With a server preview the original facets
// stay as a faint outline, so added parts are visible. Drawing only: every area comes from the API.
import type { RoofMeasurement } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { cn } from '@/lib/cn';
import { formatArea, formatLength } from '@/lib/format';
import {
  bbox,
  centroid,
  EDGE_STYLE,
  outerRing,
  snapPoint,
  snapTargets,
  type PlanFrame,
  type SnapResult,
  type XY,
} from '../plan-geometry';

/** Snap radius on screen. */
const SNAP_PX = 12;
/** A drag shorter than this (metres) is a click, not a move. */
const MIN_MOVE_M = 0.02;

const toSvg = ([x, y]: XY): XY => [x, -y];
const points = (pts: readonly XY[]) => pts.map((p) => toSvg(p).join(',')).join(' ');
const near = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01;

interface Drag {
  facetId: string;
  index: number;
  from: XY;
  snap: SnapResult;
  pointerId: number;
}

export interface PlanEditorProps {
  /** What is drawn and edited: the server preview when there is one, else the current measurement. */
  measurement: RoofMeasurement;
  /** The current (uncorrected) measurement, drawn as an outline when `measurement` is a preview. */
  base?: RoofMeasurement | null;
  frame: PlanFrame;
  selectedFacetId: string | null;
  onSelectFacet: (id: string) => void;
  selectedVertex: number | null;
  onSelectVertex: (index: number) => void;
  /** Drag finished: the vertex moved to `to` (plan metres, snapped). */
  onMoveVertex: (facetId: string, index: number, to: XY) => void;
  changedFacetIds?: ReadonlySet<string>;
  errorFacetIds?: ReadonlySet<string>;
  className?: string;
}

export function PlanEditor({
  measurement,
  base,
  frame,
  selectedFacetId,
  onSelectFacet,
  selectedVertex,
  onSelectVertex,
  onMoveVertex,
  changedFacetIds,
  errorFacetIds,
  className,
}: PlanEditorProps) {
  const t = useTranslations('admin.correction.plan');
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  const geo = useMemo(() => {
    const { project } = frame;
    const facets = measurement.facets.map((f) => {
      const ring = outerRing(f.polygon).map(project);
      return { facet: f, ring, center: centroid(ring) };
    });
    const footprint = outerRing(measurement.building.footprint).map(project);
    const ghost =
      base && base !== measurement ? base.facets.map((f) => outerRing(f.polygon).map(project)) : [];
    const edges = measurement.edges.map((e) => ({ edge: e, pts: e.line.coordinates.map(project) }));
    const b = bbox([...facets.flatMap((f) => f.ring), ...footprint, ...ghost.flat()]);
    const size = Math.max(b.maxX - b.minX, b.maxY - b.minY, 4);
    const pad = size * 0.08;
    const viewBox = [b.minX - pad, -b.maxY - pad, b.maxX - b.minX + 2 * pad, b.maxY - b.minY + 2 * pad];
    return {
      facets,
      footprint,
      ghost,
      edges,
      viewBox,
      size,
      labelSize: Math.min(Math.max(size / 30, 0.35), 1.1),
    };
  }, [measurement, base, frame]);

  const selected = geo.facets.find((f) => f.facet.id === selectedFacetId);
  const handles = selected ? selected.ring.slice(0, -1) : [];
  const handleR = geo.size / 110;

  /** Screen → plan metres. */
  const toPlan = (ev: ReactPointerEvent): XY | null => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM?.();
    if (!svg || !ctm) return null;
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
    return [p.x, -p.y];
  };
  const metresPerPx = () => {
    const w = svgRef.current?.getBoundingClientRect().width || 1;
    return (geo.viewBox[2] ?? 1) / w;
  };

  const startDrag = (ev: ReactPointerEvent<SVGCircleElement>, index: number) => {
    if (!selected || ev.button !== 0) return;
    ev.stopPropagation();
    ev.currentTarget.setPointerCapture?.(ev.pointerId);
    onSelectVertex(index);
    const from = handles[index]!;
    setDrag({
      facetId: selected.facet.id,
      index,
      from,
      snap: { point: from, kind: 'none' },
      pointerId: ev.pointerId,
    });
  };
  const moveDrag = (ev: ReactPointerEvent) => {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    const p = toPlan(ev);
    if (!p) return;
    const rings = [...geo.facets.map((f) => f.ring), geo.footprint];
    setDrag({ ...drag, snap: snapPoint(p, snapTargets(rings, drag.from), SNAP_PX * metresPerPx()) });
  };
  const endDrag = (ev: ReactPointerEvent) => {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    const to = drag.snap.point;
    setDrag(null);
    if (Math.hypot(to[0] - drag.from[0], to[1] - drag.from[1]) >= MIN_MOVE_M)
      onMoveVertex(drag.facetId, drag.index, to);
  };

  // While dragging, every facet that shares the vertex follows it (as the server will move it).
  const dragged = drag
    ? geo.facets
        .filter((f) => f.ring.some((p) => near(p, drag.from)))
        .map((f) => f.ring.map((p) => (near(p, drag.from) ? drag.snap.point : p)))
    : [];

  const fillOf = (id: string, flat: boolean) => {
    if (errorFacetIds?.has(id)) return 'rgb(var(--danger) / 0.22)';
    if (id === selectedFacetId) return 'rgb(var(--accent) / 0.45)';
    if (changedFacetIds?.has(id)) return 'rgb(var(--info) / 0.2)';
    return flat ? 'rgb(var(--line) / 0.9)' : 'rgb(var(--graphite) / 0.14)';
  };

  return (
    <div className={cn('relative', className)}>
      <svg
        ref={svgRef}
        viewBox={geo.viewBox.join(' ')}
        className="h-full w-full touch-none select-none"
        role="group"
        aria-label={t('label')}
        data-testid="plan-editor"
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={() => setDrag(null)}
      >
        {geo.facets.map(({ facet: f, ring }) => (
          <polygon
            key={f.id}
            points={points(ring)}
            data-facet-id={f.id}
            data-changed={changedFacetIds?.has(f.id) || undefined}
            data-error={errorFacetIds?.has(f.id) || undefined}
            role="button"
            tabIndex={0}
            aria-pressed={f.id === selectedFacetId}
            aria-label={t('facet', { id: f.id, area: formatArea(f.areaSlopedM2) })}
            onClick={() => onSelectFacet(f.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectFacet(f.id);
              }
            }}
            className="cursor-pointer outline-none focus-visible:[stroke:rgb(var(--accent))] focus-visible:[stroke-width:3]"
            fill={fillOf(f.id, f.orientation === 'FLAT')}
            stroke={errorFacetIds?.has(f.id) ? 'rgb(var(--danger))' : 'rgb(var(--ink) / 0.45)'}
            strokeWidth={errorFacetIds?.has(f.id) ? 2.5 : 1}
            vectorEffect="non-scaling-stroke"
          />
        ))}

        {geo.edges.map(({ edge: e, pts }) => {
          const s = EDGE_STYLE[e.type];
          return (
            <polyline
              key={e.id}
              points={points(pts)}
              fill="none"
              stroke={`rgb(var(--${s.token}) / 0.75)`}
              strokeWidth={s.width * 0.7}
              strokeDasharray={s.dash}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          );
        })}

        {/* Original facets under a preview: what the correction added or removed stands out. */}
        {geo.ghost.map((ring, i) => (
          <polygon
            key={`ghost-${i}`}
            points={points(ring)}
            fill="none"
            stroke="rgb(var(--ink) / 0.55)"
            strokeWidth={1}
            strokeDasharray="2 3"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
            data-testid="plan-ghost"
          />
        ))}

        <polygon
          points={points(geo.footprint)}
          fill="none"
          stroke="rgb(var(--ink))"
          strokeWidth={1.4}
          strokeDasharray="6 4"
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
          data-testid="plan-footprint"
        />

        {geo.facets.map(({ facet: f, center }) => {
          const [x, y] = toSvg(center);
          return (
            <text
              key={`label-${f.id}`}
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

        {dragged.map((ring, i) => (
          <polygon
            key={`drag-${i}`}
            points={points(ring)}
            fill="rgb(var(--accent) / 0.18)"
            stroke="rgb(var(--accent))"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        ))}

        {selected &&
          handles.map((p, i) => {
            const [x, y] = toSvg(drag?.index === i ? drag.snap.point : p);
            const active = i === selectedVertex;
            return (
              <circle
                key={`v-${i}`}
                cx={x}
                cy={y}
                r={active ? handleR * 1.35 : handleR}
                role="button"
                tabIndex={0}
                aria-pressed={active}
                aria-label={t('vertex', { n: i + 1, facet: selected.facet.id })}
                data-vertex-index={i}
                onPointerDown={(e) => startDrag(e, i)}
                onClick={() => onSelectVertex(i)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectVertex(i);
                  }
                }}
                className="cursor-move outline-none focus-visible:[stroke:rgb(var(--ink))] focus-visible:[stroke-width:3]"
                fill={active ? 'rgb(var(--accent))' : 'rgb(var(--surface))'}
                stroke="rgb(var(--ink))"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}

        {drag && drag.snap.kind !== 'none' && (
          <rect
            x={drag.snap.point[0] - handleR * 1.8}
            y={-drag.snap.point[1] - handleR * 1.8}
            width={handleR * 3.6}
            height={handleR * 3.6}
            fill="none"
            stroke="rgb(var(--info))"
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        )}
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

      {drag && (
        <p
          className="pointer-events-none absolute bottom-3 left-3 rounded border border-ink/80 bg-surface px-2 py-1 font-mono text-xs"
          aria-live="polite"
        >
          {t('dragInfo', {
            dx: formatLength(drag.snap.point[0] - drag.from[0]),
            dy: formatLength(drag.snap.point[1] - drag.from[1]),
          })}
          {drag.snap.kind !== 'none' && ` · ${t(`snap.${drag.snap.kind}`)}`}
        </p>
      )}
    </div>
  );
}

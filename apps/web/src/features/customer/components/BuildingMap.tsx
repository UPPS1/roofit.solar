'use client';

// Building choice map (FE-2.1, FE-2.2). Browser only: load it with next/dynamic({ ssr: false }).
// Basemap: Maa- ja Ruumiamet orthophoto (WMTS, Web Mercator, zoom ≤ 18, overzoomed to 20), unless
// NEXT_PUBLIC_BASEMAP_STYLE_URL points at another MapLibre style.
import 'maplibre-gl/dist/maplibre-gl.css';
import type { BuildingCandidate } from '@roofit/contracts';
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type StyleSpecification,
} from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

// MapLibre 6 runs its worker from a separate file; webpack emits it and resolves the URL.
setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString());

const ORTHOPHOTO_TILES = 'https://tiles.maaamet.ee/tm/wmts/1.0.0/foto/default/GMC/{z}/{y}/{x}.jpg';
const MAX_ZOOM = 20;
const FIT_MAX_ZOOM = 19;

type LngLatTuple = [number, number];
const toLngLat = (p: readonly number[]): LngLatTuple => [p[0] ?? 0, p[1] ?? 0];

function basemapStyle(attribution: string): string | StyleSpecification {
  const custom = process.env.NEXT_PUBLIC_BASEMAP_STYLE_URL;
  if (custom) return custom;
  return {
    version: 8,
    sources: {
      orthophoto: {
        type: 'raster',
        tiles: [ORTHOPHOTO_TILES],
        tileSize: 256,
        maxzoom: 18,
        attribution,
      },
    },
    layers: [{ id: 'orthophoto', type: 'raster', source: 'orthophoto' }],
  };
}

/** Design token from globals.css ("238 118 35") as a colour MapLibre understands. */
function tokenColor(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  return v ? `rgb(${v.split(/\s+/).join(',')})` : fallback;
}

/**
 * Where a building's number pin goes: its northernmost corner, so the pin sits on the roof edge and
 * never hides the address point inside the footprint.
 */
export function pinPosition(ring: readonly (readonly number[])[]): LngLatTuple {
  let best: LngLatTuple | null = null;
  for (const p of ring) {
    const ll = toLngLat(p);
    if (!best || ll[1] > best[1]) best = ll;
  }
  return best ?? [0, 0];
}

function buildingFeatures(buildings: readonly BuildingCandidate[], selectedId: string | null) {
  return {
    type: 'FeatureCollection' as const,
    features: buildings.map((b) => ({
      type: 'Feature' as const,
      properties: { id: b.id, selected: b.id === selectedId },
      geometry: { type: 'Polygon' as const, coordinates: b.footprint.coordinates },
    })),
  };
}

export interface BuildingMapProps {
  center: { lat: number; lng: number };
  /** Candidates in display order; the marker numbers match the list below the map. */
  buildings: readonly BuildingCandidate[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  className?: string;
}

export default function BuildingMap({
  center,
  buildings,
  selectedId,
  onSelect,
  className,
}: BuildingMapProps) {
  const t = useTranslations('customer.building.map');
  const texts = useMemo(
    () => ({
      attribution: t('attribution'),
      unavailable: t('unavailable'),
      locale: {
        'Map.Title': t('title'),
        'NavigationControl.ZoomIn': t('zoomIn'),
        'NavigationControl.ZoomOut': t('zoomOut'),
        'NavigationControl.ResetBearing': t('resetBearing'),
        'AttributionControl.ToggleAttribution': t('toggleAttribution'),
        'AttributionControl.MapFeedback': t('mapFeedback'),
        'CooperativeGesturesHandler.WindowsHelpText': t('gestureWindows'),
        'CooperativeGesturesHandler.MacHelpText': t('gestureMac'),
        'CooperativeGesturesHandler.MobileHelpText': t('gestureMobile'),
      },
    }),
    [t],
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const onSelectRef = useRef(onSelect);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  // Create the map once per address.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container,
        style: basemapStyle(texts.attribution),
        center: [center.lng, center.lat],
        zoom: 18,
        maxZoom: MAX_ZOOM,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        // On phones the map is full width: one finger scrolls the page, two move the map.
        cooperativeGestures: window.matchMedia('(pointer: coarse)').matches,
        attributionControl: { compact: true },
        locale: texts.locale,
        fadeDuration: 0,
      });
    } catch (err) {
      console.warn('[BuildingMap] map could not start', err);
      setFailed(true);
      return;
    }
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

    map.on('load', () => {
      const accent = tokenColor('accent', '#EE7623');
      const ink = tokenColor('ink', '#161616');
      map.addSource('buildings', { type: 'geojson', data: buildingFeatures([], null) });
      map.addSource('address', {
        type: 'geojson',
        data: { type: 'Point', coordinates: [center.lng, center.lat] },
      });
      map.addLayer({
        id: 'buildings-fill',
        type: 'fill',
        source: 'buildings',
        paint: {
          'fill-color': ['case', ['get', 'selected'], accent, '#ffffff'],
          'fill-opacity': ['case', ['get', 'selected'], 0.35, 0.15],
        },
      });
      map.addLayer({
        id: 'buildings-line',
        type: 'line',
        source: 'buildings',
        paint: {
          'line-color': ['case', ['get', 'selected'], accent, '#ffffff'],
          'line-width': ['case', ['get', 'selected'], 3.5, 1.5],
        },
      });
      map.addLayer({
        id: 'address',
        type: 'circle',
        source: 'address',
        paint: {
          'circle-radius': 6,
          'circle-color': ink,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2.5,
        },
      });
      map.on('click', 'buildings-fill', (e) => {
        const id: unknown = e.features?.[0]?.properties?.id;
        if (typeof id === 'string') onSelectRef.current(id);
      });
      map.on('mouseenter', 'buildings-fill', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'buildings-fill', () => {
        map.getCanvas().style.cursor = '';
      });
      setLoaded(true);
    });
    // Tiles outside the orthophoto coverage 404; that is not worth an error in the console.
    map.on('error', (e) => console.debug('[BuildingMap]', e.error?.message));

    mapRef.current = map;
    return () => {
      for (const m of markersRef.current) m.remove();
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      setLoaded(false);
    };
  }, [center.lat, center.lng, texts]);

  // Footprints, selection and numbered pins.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    (map.getSource('buildings') as GeoJSONSource | undefined)?.setData(
      buildingFeatures(buildings, selectedId),
    );
    for (const m of markersRef.current) m.remove();
    markersRef.current = buildings.map((b, i) => {
      const selected = b.id === selectedId;
      const el = document.createElement('span');
      el.textContent = String(i + 1);
      el.setAttribute('aria-hidden', 'true');
      el.dataset.buildingId = b.id;
      el.className = cn(
        'flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-white font-mono text-xs font-medium shadow-md',
        selected ? 'bg-accent text-ink' : 'bg-graphite text-paper',
      );
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onSelectRef.current(b.id);
      });
      return new Marker({ element: el, anchor: 'bottom', offset: [0, -2] })
        .setLngLat(pinPosition(b.footprint.coordinates[0] ?? []))
        .addTo(map);
    });
  }, [buildings, selectedId, loaded]);

  // Frame the address and all candidates when the candidates arrive.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || buildings.length === 0) return;
    const bounds = new LngLatBounds([center.lng, center.lat], [center.lng, center.lat]);
    for (const b of buildings) for (const p of b.footprint.coordinates[0] ?? []) bounds.extend(toLngLat(p));
    map.fitBounds(bounds, { padding: 56, maxZoom: FIT_MAX_ZOOM, duration: 0 });
  }, [buildings, loaded, center.lat, center.lng]);

  if (failed) {
    return (
      <div
        className={cn(
          'flex items-center justify-center bg-surface p-6 text-center text-ink-muted',
          className,
        )}
      >
        {texts.unavailable}
      </div>
    );
  }
  return <div ref={containerRef} className={cn('bg-graphite/10', className)} data-testid="building-map" />;
}

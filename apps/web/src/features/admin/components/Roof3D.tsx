'use client';

// 3D roof (hackathon plan, FE-6): the docs/prototypes/pilliroo-3d prototype rebuilt from the contract, so it
// works for every measurement with Facet.vertexHeightsM (CC-1). Facets from polygon + vertex heights,
// walls under every outer roof edge, panels projected onto their facet's plane, edges coloured by type.
// Browser only: load with next/dynamic({ ssr: false }).
import type { EdgeType, PanelLayout, RoofMeasurement } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { cn } from '@/lib/cn';
import { EDGE_STYLE, measurementProjection, outerRing, type XY } from '../plan-geometry';

export interface Roof3DLayers {
  walls: boolean;
  panels: boolean;
  edges: boolean;
}

export interface Roof3DProps {
  measurement: RoofMeasurement;
  layout?: PanelLayout | null;
  selectedFacetId: string | null;
  onSelectFacet: (id: string) => void;
  layers: Roof3DLayers;
  className?: string;
}

const COLORS = {
  roof: 0x5d6268,
  flat: 0x8e9297,
  wall: 0xdedbd2,
  panel: 0x1d2126,
  panelEdge: 0xc9ccd1,
  ground: 0xc4c9b4,
};

/** Design token → THREE colour (falls back if CSS vars are unavailable). */
function tokenHex(name: string, fallback: number): number {
  if (typeof document === 'undefined') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  const [r, g, b] = v.split(/\s+/).map(Number);
  return r === undefined || g === undefined || b === undefined || Number.isNaN(b)
    ? fallback
    : (r << 16) | (g << 8) | b;
}

const llKey = (p: readonly number[]) => `${(p[0] ?? 0).toFixed(8)},${(p[1] ?? 0).toFixed(8)}`;

interface Built {
  facetMeshes: Map<string, THREE.Mesh>;
  walls: THREE.Group;
  panels: THREE.Group;
  edges: THREE.Group;
}

/** World coordinates: x east, y up, z south (north = −z). */
function buildRoof(m: RoofMeasurement, layout: PanelLayout | null | undefined, scene: THREE.Scene): Built {
  const project = measurementProjection(m);
  const toWorld = ([x, y]: XY, h: number) => new THREE.Vector3(x, h, -y);

  const facetMeshes = new Map<string, THREE.Mesh>();
  const heightAt = new Map<string, number>();
  const segmentUse = new Map<string, number>();
  const segKey = (a: readonly number[], b: readonly number[]) => [llKey(a), llKey(b)].sort().join('|');

  // Facets
  const facetPlanes = new Map<string, { normal: THREE.Vector3; point: THREE.Vector3 }>();
  for (const f of m.facets) {
    const ring = outerRing(f.polygon);
    const heights = f.vertexHeightsM ?? [];
    const n = ring.length - 1; // closed ring: last == first
    const pts2 = ring.slice(0, n).map(project);
    const pts3 = pts2.map((p, i) => toWorld(p, heights[i] ?? 0));
    ring.forEach((p, i) => heightAt.set(llKey(p), heights[i] ?? 0));
    for (let i = 0; i < n; i++) {
      const k = segKey(ring[i]!, ring[i + 1]!);
      segmentUse.set(k, (segmentUse.get(k) ?? 0) + 1);
    }

    const tris = THREE.ShapeUtils.triangulateShape(
      pts2.map(([x, y]) => new THREE.Vector2(x, y)),
      [],
    );
    const geom = new THREE.BufferGeometry().setFromPoints(pts3);
    geom.setIndex(tris.flat());
    geom.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geom,
      new THREE.MeshStandardMaterial({
        color: f.orientation === 'FLAT' ? COLORS.flat : COLORS.roof,
        roughness: 0.85,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    );
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.facetId = f.id;
    mesh.userData.baseColor = f.orientation === 'FLAT' ? COLORS.flat : COLORS.roof;
    scene.add(mesh);
    facetMeshes.set(f.id, mesh);

    // Plane through the facet (Newell normal) for placing panels.
    const normal = new THREE.Vector3();
    for (let i = 0; i < pts3.length; i++) {
      const a = pts3[i]!;
      const b = pts3[(i + 1) % pts3.length]!;
      normal.x += (a.y - b.y) * (a.z + b.z);
      normal.y += (a.z - b.z) * (a.x + b.x);
      normal.z += (a.x - b.x) * (a.y + b.y);
    }
    normal.normalize();
    if (normal.y < 0) normal.negate();
    facetPlanes.set(f.id, { normal, point: pts3[0] ?? new THREE.Vector3() });
  }

  // Walls: every facet segment that no other facet shares is an outer edge; drop a wall to the ground.
  const walls = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    color: COLORS.wall,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  for (const f of m.facets) {
    const ring = outerRing(f.polygon);
    const heights = f.vertexHeightsM ?? [];
    for (let i = 0; i < ring.length - 1; i++) {
      if ((segmentUse.get(segKey(ring[i]!, ring[i + 1]!)) ?? 0) > 1) continue;
      const a = project(ring[i]!);
      const b = project(ring[i + 1]!);
      const ha = heights[i] ?? 0;
      const hb = heights[i + 1] ?? 0;
      const g = new THREE.BufferGeometry().setFromPoints([
        toWorld(a, 0),
        toWorld(b, 0),
        toWorld(b, hb),
        toWorld(a, 0),
        toWorld(b, hb),
        toWorld(a, ha),
      ]);
      g.computeVertexNormals();
      const wall = new THREE.Mesh(g, wallMat);
      wall.castShadow = wall.receiveShadow = true;
      walls.add(wall);
    }
  }
  scene.add(walls);

  // Panels on their facet's plane, lifted a few cm.
  const panels = new THREE.Group();
  const panelMat = new THREE.MeshStandardMaterial({
    color: COLORS.panel,
    roughness: 0.35,
    metalness: 0.2,
    side: THREE.DoubleSide,
  });
  const panelEdgeMat = new THREE.LineBasicMaterial({ color: COLORS.panelEdge });
  for (const p of layout?.panels ?? []) {
    const plane = facetPlanes.get(p.facetId);
    if (!plane) continue;
    const ring = outerRing(p.polygon);
    const pts = ring.slice(0, ring.length - 1).map((c) => {
      const [x, y] = project(c);
      // Solve the plane for the height at (x, -y): n·(P - P0) = 0.
      const { normal: nv, point: p0 } = plane;
      const h = Math.abs(nv.y) < 1e-6 ? p0.y : p0.y - (nv.x * (x - p0.x) + nv.z * (-y - p0.z)) / nv.y;
      return new THREE.Vector3(x, h, -y).addScaledVector(nv, 0.05);
    });
    if (pts.length < 3) continue;
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const idx: number[] = [];
    for (let i = 1; i < pts.length - 1; i++) idx.push(0, i, i + 1);
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, panelMat);
    mesh.castShadow = true;
    panels.add(mesh);
    panels.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), panelEdgeMat));
  }
  scene.add(panels);

  // Contract edges, coloured by type (dashed types dashed).
  const edges = new THREE.Group();
  const edgeMats = new Map<EdgeType, THREE.LineBasicMaterial | THREE.LineDashedMaterial>();
  for (const [type, s] of Object.entries(EDGE_STYLE) as [EdgeType, (typeof EDGE_STYLE)[EdgeType]][]) {
    const color = tokenHex(s.token, 0x161616);
    edgeMats.set(
      type,
      s.dash
        ? new THREE.LineDashedMaterial({ color, dashSize: 0.35, gapSize: 0.25 })
        : new THREE.LineBasicMaterial({ color }),
    );
  }
  for (const e of m.edges) {
    const pts = e.line.coordinates.map((c) => toWorld(project(c), (heightAt.get(llKey(c)) ?? 0) + 0.02));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), edgeMats.get(e.type)!);
    line.computeLineDistances();
    edges.add(line);
  }
  scene.add(edges);

  return { facetMeshes, walls, panels, edges };
}

function disposeScene(scene: THREE.Scene) {
  scene.traverse((o) => {
    const obj = o as THREE.Mesh;
    obj.geometry?.dispose?.();
    const mat = obj.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else mat?.dispose?.();
  });
}

export default function Roof3D({
  measurement,
  layout,
  selectedFacetId,
  onSelectFacet,
  layers,
  className,
}: Roof3DProps) {
  const t = useTranslations('admin.view3d');
  const boxRef = useRef<HTMLDivElement>(null);
  const builtRef = useRef<Built | null>(null);
  const onSelectRef = useRef(onSelectFacet);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelectFacet;
  }, [onSelectFacet]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch (err) {
      console.warn('[Roof3D] WebGL unavailable', err);
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    box.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const built = buildRoof(measurement, layout, scene);
    builtRef.current = built;

    // Frame the building.
    const bounds = new THREE.Box3().setFromObject(scene);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const span = Math.max(size.x, size.z, 6);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f86, 1.15));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(center.x + span, span * 1.6, center.z + span * 0.8);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span });
    sun.shadow.mapSize.set(2048, 2048);
    sun.target.position.copy(center);
    scene.add(sun, sun.target);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(span * 2.2, 64),
      new THREE.MeshStandardMaterial({ color: COLORS.ground, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(center.x, -0.01, center.z);
    ground.receiveShadow = true;
    scene.add(ground);

    // North arrow on the ground (north = −z).
    scene.add(
      new THREE.ArrowHelper(
        new THREE.Vector3(0, 0, -1),
        new THREE.Vector3(center.x + span * 0.9, 0.05, center.z + span * 0.6),
        span * 0.25,
        tokenHex('accent', 0xee7623),
        span * 0.07,
        span * 0.045,
      ),
    );

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, span * 40);
    // From the south-east and above: south-facing roofs (where panels go) face the viewer.
    camera.position.set(center.x + span * 0.75, span * 0.95, center.z + span * 1.45);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(center.x, size.y * 0.35, center.z);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minDistance = span * 0.4;
    controls.maxDistance = span * 5;
    controls.update();

    const resize = () => {
      const w = box.clientWidth || 1;
      const h = box.clientHeight || 1;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(box);

    // Click (not drag) on a facet selects it.
    const ray = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let down: { x: number; y: number } | null = null;
    const facetAt = (ev: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      pointer.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObjects([...built.facetMeshes.values()], false)[0];
      return (hit?.object.userData.facetId as string | undefined) ?? null;
    };
    const onDown = (ev: PointerEvent) => {
      down = { x: ev.clientX, y: ev.clientY };
    };
    const onUp = (ev: PointerEvent) => {
      if (down && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 5) {
        const id = facetAt(ev);
        if (id) onSelectRef.current(id);
      }
      down = null;
    };
    const onMove = (ev: PointerEvent) => {
      if (!down) renderer.domElement.style.cursor = facetAt(ev) ? 'pointer' : 'grab';
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointermove', onMove);

    let frame = 0;
    const loop = () => {
      controls.update();
      renderer.render(scene, camera);
      frame = requestAnimationFrame(loop);
    };
    loop();
    setReady(true);

    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointermove', onMove);
      controls.dispose();
      disposeScene(scene);
      renderer.dispose();
      renderer.domElement.remove();
      builtRef.current = null;
      setReady(false);
    };
  }, [measurement, layout]);

  // Selection colour.
  useEffect(() => {
    const built = builtRef.current;
    if (!built) return;
    const accent = tokenHex('accent', 0xee7623);
    for (const [id, mesh] of built.facetMeshes) {
      (mesh.material as THREE.MeshStandardMaterial).color.setHex(
        id === selectedFacetId ? accent : (mesh.userData.baseColor as number),
      );
    }
  }, [selectedFacetId, ready]);

  // Layer visibility.
  useEffect(() => {
    const built = builtRef.current;
    if (!built) return;
    built.walls.visible = layers.walls;
    built.panels.visible = layers.panels;
    built.edges.visible = layers.edges;
  }, [layers.walls, layers.panels, layers.edges, ready]);

  if (failed) {
    return (
      <div className={cn('flex items-center justify-center p-6 text-center text-ink-muted', className)}>
        {t('unavailable')}
      </div>
    );
  }
  return (
    <div
      ref={boxRef}
      className={cn('cursor-grab', className)}
      role="img"
      aria-label={t('label')}
      data-testid="roof-3d"
    />
  );
}

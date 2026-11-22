'use client';

// Customer 3D (first slice): the LOD2 building from Facet.vertexHeightsM, with the contract PanelLayout
// drawn as a separate overlay. Panel positions come from roofView.panels — we do not run a layout engine.
// Camera / lights / orbit follow docs/prototypes/pilliroo-3d. Browser only: next/dynamic({ ssr: false }).
import type { PlacedPanel, PublicRoofView } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  measurementProjection,
  outerRing,
  vertexKey,
  type RoofShape,
  type XY,
} from '@/components/roof/plan-geometry';
import { cn } from '@/lib/cn';

export interface LayoutOverlayLayers {
  walls: boolean;
  panels: boolean;
}

export interface LayoutOverlay3DProps {
  view: PublicRoofView;
  selectedFacetId: string | null;
  onSelectFacet: (id: string) => void;
  layers: LayoutOverlayLayers;
  className?: string;
}

/** Roofit graphite modules on a mid-grey LOD2 roof so the overlay reads as a second layer. */
const COLORS = {
  roof: 0x6a6e72,
  flat: 0x8e9297,
  wall: 0xdedbd2,
  panel: 0x16181c,
  panelEdge: 0xd4d6da,
  seam: 0x9aa0a6,
  ground: 0xc4c9b4,
};

const PANEL_LIFT = 0.025;
const PANEL_THICKNESS = 0.04;

function tokenHex(name: string, fallback: number): number {
  if (typeof document === 'undefined') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  const [r, g, b] = v.split(/\s+/).map(Number);
  return r === undefined || g === undefined || b === undefined || Number.isNaN(b)
    ? fallback
    : (r << 16) | (g << 8) | b;
}

interface Built {
  facetMeshes: Map<string, THREE.Mesh>;
  walls: THREE.Group;
  panels: THREE.Group;
}

function toWorld([x, y]: XY, h: number) {
  return new THREE.Vector3(x, h, -y);
}

function facetPlane(pts3: THREE.Vector3[]) {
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
  return { normal, point: pts3[0] ?? new THREE.Vector3() };
}

function heightOnPlane(plane: { normal: THREE.Vector3; point: THREE.Vector3 }, x: number, y: number): number {
  const { normal: nv, point: p0 } = plane;
  if (Math.abs(nv.y) < 1e-6) return p0.y;
  return p0.y - (nv.x * (x - p0.x) + nv.z * (-y - p0.z)) / nv.y;
}

/** Thin prism + a standing-seam line along the long axis (Roofit NuClick is a long module). */
function addPanelMesh(
  pts: THREE.Vector3[],
  normal: THREE.Vector3,
  group: THREE.Group,
  panelMat: THREE.Material,
  edgeMat: THREE.LineBasicMaterial,
  seamMat: THREE.LineBasicMaterial,
) {
  if (pts.length < 3) return;
  const top = pts.map((p) => p.clone().addScaledVector(normal, PANEL_THICKNESS));
  const bot = pts;
  const verts = [...bot, ...top];
  const idx: number[] = [];
  const n = pts.length;
  for (let i = 1; i < n - 1; i++) idx.push(n, n + i, n + i + 1); // top
  for (let i = 1; i < n - 1; i++) idx.push(0, i + 1, i); // bottom, inward
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    idx.push(i, j, n + j, i, n + j, n + i);
  }
  const geom = new THREE.BufferGeometry().setFromPoints(verts);
  geom.setIndex(idx);
  geom.computeVertexNormals();
  const mesh = new THREE.Mesh(geom, panelMat);
  mesh.castShadow = true;
  group.add(mesh);
  group.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(top), edgeMat));

  if (n >= 4) {
    const len = (a: THREE.Vector3, b: THREE.Vector3) => a.distanceTo(b);
    const longFirst = len(top[0]!, top[1]!) >= len(top[1]!, top[2]!);
    const a = longFirst ? top[1]!.clone().lerp(top[2]!, 0.5) : top[0]!.clone().lerp(top[1]!, 0.5);
    const b = longFirst ? top[3]!.clone().lerp(top[0]!, 0.5) : top[2]!.clone().lerp(top[3]!, 0.5);
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), seamMat));
  }
}

function buildScene(view: PublicRoofView, scene: THREE.Scene): Built {
  const shape: RoofShape = {
    facets: view.facets,
    edges: view.edges,
    building: { footprint: view.footprint },
  };
  const project = measurementProjection(shape);
  const facetMeshes = new Map<string, THREE.Mesh>();
  const segmentUse = new Map<string, number>();
  const segKey = (a: readonly number[], b: readonly number[]) =>
    [vertexKey(a), vertexKey(b)].sort().join('|');
  const facetPlanes = new Map<string, { normal: THREE.Vector3; point: THREE.Vector3 }>();

  for (const f of view.facets) {
    const ring = outerRing(f.polygon);
    const heights = f.vertexHeightsM ?? [];
    const n = ring.length - 1;
    const pts2 = ring.slice(0, n).map(project);
    const pts3 = pts2.map((p, i) => toWorld(p, heights[i] ?? 0));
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
    facetPlanes.set(f.id, facetPlane(pts3));
  }

  const walls = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    color: COLORS.wall,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  for (const f of view.facets) {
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

  const panels = new THREE.Group();
  const panelMat = new THREE.MeshStandardMaterial({
    color: COLORS.panel,
    roughness: 0.35,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });
  const panelEdgeMat = new THREE.LineBasicMaterial({ color: COLORS.panelEdge });
  const seamMat = new THREE.LineBasicMaterial({ color: COLORS.seam });
  for (const p of view.panels as readonly PlacedPanel[]) {
    const plane = facetPlanes.get(p.facetId);
    if (!plane) continue;
    const ring = outerRing(p.polygon);
    const pts = ring.slice(0, ring.length - 1).map((c) => {
      const [x, y] = project(c);
      const h = heightOnPlane(plane, x, y);
      return new THREE.Vector3(x, h, -y).addScaledVector(plane.normal, PANEL_LIFT);
    });
    addPanelMesh(pts, plane.normal, panels, panelMat, panelEdgeMat, seamMat);
  }
  scene.add(panels);

  return { facetMeshes, walls, panels };
}

function disposeObject(root: THREE.Object3D) {
  root.traverse((o) => {
    const obj = o as THREE.Mesh;
    obj.geometry?.dispose?.();
    const mat = obj.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else mat?.dispose?.();
  });
}

export default function LayoutOverlay3D({
  view,
  selectedFacetId,
  onSelectFacet,
  layers,
  className,
}: LayoutOverlay3DProps) {
  const t = useTranslations('customer.status');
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
      console.warn('[LayoutOverlay3D] WebGL unavailable', err);
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    box.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const built = buildScene(view, scene);
    builtRef.current = built;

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
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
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

    const accent = tokenHex('accent', 0xee7623);
    scene.add(
      new THREE.ArrowHelper(
        new THREE.Vector3(0, 0, -1),
        new THREE.Vector3(center.x + span * 0.9, 0.05, center.z + span * 0.6),
        span * 0.25,
        accent,
        span * 0.07,
        span * 0.045,
      ),
    );

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, span * 40);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(center.x, size.y * 0.35, center.z);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minDistance = span * 0.4;
    controls.maxDistance = span * 5;
    const startOffset = new THREE.Vector3(span * 0.75, span * 0.95, span * 1.45);
    let userMoved = false;
    controls.addEventListener('start', () => {
      userMoved = true;
    });
    const fitCamera = (aspect: number) => {
      if (userMoved) return;
      const back = Math.max(1, 1.15 / aspect);
      camera.position.copy(controls.target).add(startOffset.clone().multiplyScalar(back));
      controls.update();
    };
    fitCamera(1.6);

    const resize = () => {
      const w = box.clientWidth || 1;
      const h = box.clientHeight || 1;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      fitCamera(w / h);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(box);

    const ray = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const facetAt = (ev: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      pointer.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObjects([...built.facetMeshes.values()], false)[0];
      return (hit?.object.userData.facetId as string | undefined) ?? null;
    };

    let down: { x: number; y: number } | null = null;
    const onDown = (ev: PointerEvent) => {
      down = { x: ev.clientX, y: ev.clientY };
    };
    const onUp = (ev: PointerEvent) => {
      const click = down && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 5;
      down = null;
      if (!click) return;
      const id = facetAt(ev);
      if (id) onSelectRef.current(id);
    };
    const onMove = (ev: PointerEvent) => {
      if (down) return;
      renderer.domElement.style.cursor = facetAt(ev) ? 'pointer' : 'grab';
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
      disposeObject(scene);
      renderer.dispose();
      renderer.domElement.remove();
      builtRef.current = null;
      setReady(false);
    };
  }, [view]);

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

  useEffect(() => {
    const built = builtRef.current;
    if (!built) return;
    built.walls.visible = layers.walls;
    built.panels.visible = layers.panels;
  }, [layers.walls, layers.panels, ready]);

  if (failed) {
    return (
      <div
        className={cn('flex items-center justify-center p-6 text-center text-ink-muted', className)}
        data-testid="layout-overlay-3d"
      >
        {t('overlayUnavailable')}
      </div>
    );
  }
  return (
    <div
      ref={boxRef}
      className={cn('relative cursor-grab', className)}
      role="img"
      aria-label={t('overlayLabel')}
      data-testid="layout-overlay-3d"
    />
  );
}

'use client';

// 3D roof (admin FE-6; customer status page, CC-4): the docs/prototypes/pilliroo-3d prototype rebuilt from the contract, so it
// works for every measurement with Facet.vertexHeightsM (CC-1). Facets from polygon + vertex heights,
// walls under every outer roof edge, panels projected onto their facet's plane, edges coloured by type.
// Point-to-point measuring: click two points; the cursor snaps to roof corners and the wall foot below them.
// Browser only: load with next/dynamic({ ssr: false }).
import type { EdgeType, PlacedPanel } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { cn } from '@/lib/cn';
import { formatLength } from '@/lib/format';
import {
  EDGE_STYLE,
  heightLookup,
  measureParts,
  measurementProjection,
  outerRing,
  vertexKey,
  type RoofShape,
  type Vec3,
  type XY,
} from './plan-geometry';

export interface Roof3DLayers {
  walls: boolean;
  panels: boolean;
  edges: boolean;
}

/** One point-to-point measurement in world coordinates (x east, y up, z south, metres). */
export interface Measure3D {
  id: string;
  a: Vec3;
  b: Vec3;
}

/** Only the panels are drawn; a full `PanelLayout` fits, so does the customer's view. */
export type PanelSet = { panels: readonly PlacedPanel[] };

export interface Roof3DProps {
  measurement: RoofShape;
  layout?: PanelSet | null;
  selectedFacetId: string | null;
  onSelectFacet: (id: string) => void;
  layers: Roof3DLayers;
  /** Clicks place measuring points instead of selecting facets. */
  measureMode?: boolean;
  measurements?: readonly Measure3D[];
  onMeasure?: (a: Vec3, b: Vec3) => void;
  /** CC-9: facet colours for the AI review's remarks (shaded, does not match the photo). */
  facetTints?: Readonly<Record<string, number>>;
  /** Hero use: no ground disc or north arrow (only a soft shadow), slowly turning, no zoom. */
  bare?: boolean;
  className?: string;
}

const COLORS = {
  roof: 0x5d6268,
  flat: 0x8e9297,
  wall: 0xdedbd2,
  panel: 0x1d2126,
  obstacle: 0xa7aaa8,
  chimney: 0x8a4f3d,
  panelEdge: 0xc9ccd1,
  ground: 0xc4c9b4,
};

/** Snap to a corner when the pointer is this close to it on screen. */
const SNAP_PX = 14;
/** Drawn on top of the model so measurements stay visible from any angle. */
const OVERLAY_ORDER = 999;

/** Design token → THREE colour (falls back if CSS vars are unavailable). */
function tokenHex(name: string, fallback: number): number {
  if (typeof document === 'undefined') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  const [r, g, b] = v.split(/\s+/).map(Number);
  return r === undefined || g === undefined || b === undefined || Number.isNaN(b)
    ? fallback
    : (r << 16) | (g << 8) | b;
}

const toVec3 = (v: THREE.Vector3): Vec3 => [v.x, v.y, v.z];

function label(text: string, className: string): CSS2DObject {
  const el = document.createElement('div');
  el.className = className;
  el.textContent = text;
  return new CSS2DObject(el);
}

const LABEL = 'whitespace-nowrap rounded bg-ink px-1.5 py-0.5 font-mono text-[11px] text-paper shadow';
const LIVE_LABEL = 'whitespace-nowrap rounded bg-accent px-1.5 py-0.5 font-mono text-[11px] text-ink shadow';

interface Built {
  facetMeshes: Map<string, THREE.Mesh>;
  walls: THREE.Group;
  panels: THREE.Group;
  edges: THREE.Group;
  obstacles: THREE.Group;
  /** Roof corners and the wall foot under each, for snapping measuring points. */
  snapPoints: THREE.Vector3[];
}

/** World coordinates: x east, y up, z south (north = −z). */
function buildRoof(m: RoofShape, layout: PanelSet | null | undefined, scene: THREE.Scene): Built {
  const project = measurementProjection(m);
  const heightAt = heightLookup(m);
  const toWorld = ([x, y]: XY, h: number) => new THREE.Vector3(x, h, -y);

  const facetMeshes = new Map<string, THREE.Mesh>();
  const segKey = (a: readonly number[], b: readonly number[]) =>
    [vertexKey(a), vertexKey(b)].sort().join('|');
  const snap = new Map<string, THREE.Vector3>();
  const addSnap = (v: THREE.Vector3) => snap.set(`${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`, v);

  // Facets
  const facetPlanes = new Map<string, { normal: THREE.Vector3; point: THREE.Vector3 }>();
  for (const f of m.facets) {
    const ring = outerRing(f.polygon);
    const heights = f.vertexHeightsM ?? [];
    const n = ring.length - 1; // closed ring: last == first
    const pts2 = ring.slice(0, n).map(project);
    const pts3 = pts2.map((p, i) => toWorld(p, heights[i] ?? 0));
    for (const v of pts3) {
      addSnap(v.clone());
      addSnap(new THREE.Vector3(v.x, 0, v.z));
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

  // Outer edges drop to the ground. A shared edge whose roofs differ by more than 0.3 m
  // gets a wall between those two heights (the step where a lower canopy meets the house).
  const walls = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    color: COLORS.wall,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  const spans = new Map<string, { a: XY; b: XY; ha: number; hb: number }[]>();
  for (const f of m.facets) {
    const ring = outerRing(f.polygon);
    const heights = f.vertexHeightsM ?? [];
    for (let i = 0; i < ring.length - 1; i++) {
      const key = segKey(ring[i]!, ring[i + 1]!);
      const list = spans.get(key) ?? [];
      list.push({
        a: project(ring[i]!),
        b: project(ring[i + 1]!),
        ha: heights[i] ?? 0,
        hb: heights[i + 1] ?? 0,
      });
      spans.set(key, list);
    }
  }
  const addWall = (a: XY, b: XY, a0: number, b0: number, a1: number, b1: number) => {
    const g = new THREE.BufferGeometry().setFromPoints([
      toWorld(a, a0),
      toWorld(b, b0),
      toWorld(b, b1),
      toWorld(a, a0),
      toWorld(b, b1),
      toWorld(a, a1),
    ]);
    g.computeVertexNormals();
    const wall = new THREE.Mesh(g, wallMat);
    wall.castShadow = wall.receiveShadow = true;
    walls.add(wall);
  };
  for (const list of spans.values()) {
    const first = list[0]!;
    if (list.length === 1) {
      addWall(first.a, first.b, 0, 0, first.ha, first.hb);
      continue;
    }
    const other = list[1]!;
    const same =
      Math.hypot(other.a[0] - first.a[0], other.a[1] - first.a[1]) <=
      Math.hypot(other.a[0] - first.b[0], other.a[1] - first.b[1]);
    const oha = same ? other.ha : other.hb;
    const ohb = same ? other.hb : other.ha;
    if (Math.abs(first.ha - oha) <= 0.3 && Math.abs(first.hb - ohb) <= 0.3) continue;
    addWall(
      first.a,
      first.b,
      Math.min(first.ha, oha),
      Math.min(first.hb, ohb),
      Math.max(first.ha, oha),
      Math.max(first.hb, ohb),
    );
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

  // Obstacles as boxes standing on their facet (CC-9): chimneys tall, roof windows nearly flush. The
  // AI review's obstacles (ids AI…) are drawn in the accent colour so they stand out.
  const obstacles = new THREE.Group();
  const accentHex = tokenHex('accent', 0xee7623);
  const DEFAULT_HEIGHT: Record<string, number> = {
    chimney: 1.0,
    vent: 0.5,
    antenna: 1.2,
    roof_window: 0.15,
    skylight: 0.2,
    dormer: 1.2,
    other: 0.4,
  };
  for (const o of m.obstacles ?? []) {
    const ring = outerRing(o.polygon);
    const base2 = ring.slice(0, ring.length - 1).map(project);
    if (base2.length < 3) continue;
    const plane =
      (o.facetId ? facetPlanes.get(o.facetId) : undefined) ??
      [...facetPlanes.values()].sort((a, b) => b.point.y - a.point.y)[0];
    const heightOn = ([x, y]: XY) => {
      if (!plane) return 0;
      const { normal: nv, point: p0 } = plane;
      return Math.abs(nv.y) < 1e-6 ? p0.y : p0.y - (nv.x * (x - p0.x) + nv.z * (-y - p0.z)) / nv.y;
    };
    const rise = o.heightM ?? DEFAULT_HEIGHT[o.type] ?? 0.4;
    const bottom = base2.map((p) => toWorld(p, heightOn(p) - 0.05));
    // chimneys and dormers stand upright; roof windows, vents etc. follow the roof plane
    const upright = o.type === 'chimney' || o.type === 'dormer' || !plane;
    const topY = Math.max(...bottom.map((v) => v.y)) + rise;
    const top = upright
      ? base2.map((p) => toWorld(p, topY))
      : bottom.map((v) => v.clone().addScaledVector(plane.normal, rise + 0.05));
    const color = o.id.startsWith('AI') ? accentHex : o.type === 'chimney' ? COLORS.chimney : COLORS.obstacle;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide });
    const verts: THREE.Vector3[] = [];
    for (let i = 0; i < base2.length; i++) {
      const j = (i + 1) % base2.length;
      verts.push(bottom[i]!, bottom[j]!, top[j]!, bottom[i]!, top[j]!, top[i]!);
    }
    for (let i = 1; i < top.length - 1; i++) verts.push(top[0]!, top[i]!, top[i + 1]!);
    const g = new THREE.BufferGeometry().setFromPoints(verts);
    g.computeVertexNormals();
    const box = new THREE.Mesh(g, mat);
    box.castShadow = true;
    obstacles.add(box);
  }
  scene.add(obstacles);

  // Contract edges, coloured by type (dashed types dashed). Heights from the edge's own facets: the same
  // plan position can sit at two heights where a low roof meets a higher wall.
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
    const pts = e.line.coordinates.map((c) => toWorld(project(c), heightAt(c, e.facetIds) + 0.02));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), edgeMats.get(e.type)!);
    line.computeLineDistances();
    edges.add(line);
  }
  scene.add(edges);

  return { facetMeshes, walls, panels, edges, obstacles, snapPoints: [...snap.values()] };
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

interface MeasureKit {
  group: THREE.Group;
  radius: number;
  color: number;
  /** Drops a started measurement (Esc, or measuring switched off). */
  cancel: () => void;
}

function overlayMaterial(color: number, opacity = 1) {
  return new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity });
}

function marker(radius: number, mat: THREE.Material) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 12), mat);
  m.renderOrder = OVERLAY_ORDER;
  return m;
}

function segment(a: THREE.Vector3, b: THREE.Vector3, color: number) {
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([a, b]),
    new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true }),
  );
  line.renderOrder = OVERLAY_ORDER;
  return line;
}

export default function Roof3D({
  measurement,
  layout,
  selectedFacetId,
  facetTints,
  bare = false,
  onSelectFacet,
  layers,
  measureMode = false,
  measurements = [],
  onMeasure,
  className,
}: Roof3DProps) {
  const t = useTranslations('common.roof3d');
  const boxRef = useRef<HTMLDivElement>(null);
  const builtRef = useRef<Built | null>(null);
  const kitRef = useRef<MeasureKit | null>(null);
  const onSelectRef = useRef(onSelectFacet);
  const onMeasureRef = useRef(onMeasure);
  const measureModeRef = useRef(measureMode);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelectFacet;
    onMeasureRef.current = onMeasure;
  }, [onSelectFacet, onMeasure]);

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

    // Distance labels are HTML on top of the canvas; clicks go through to the canvas.
    const labels = new CSS2DRenderer();
    Object.assign(labels.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    box.appendChild(labels.domElement);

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
    // Avoid striped self-shadowing (shadow acne) on walls and flat roofs.
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    sun.target.position.copy(center);
    scene.add(sun, sun.target);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(span * 2.2, 64),
      bare
        ? new THREE.ShadowMaterial({ opacity: 0.16 })
        : new THREE.MeshStandardMaterial({ color: COLORS.ground, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(center.x, -0.01, center.z);
    ground.receiveShadow = true;
    scene.add(ground);

    // North arrow on the ground (north = −z).
    const accent = tokenHex('accent', 0xee7623);
    if (!bare)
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
    if (bare) {
      controls.autoRotate = true;
      controls.autoRotateSpeed = 0.6;
      controls.enableZoom = false;
    }
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minDistance = span * 0.4;
    controls.maxDistance = span * 5;
    // From the south-east and above: south-facing roofs (where panels go) face the viewer. A narrow
    // (portrait, phone) view moves the camera back so the whole house fits — until the user takes over.
    const startOffset = new THREE.Vector3(span * 0.75, span * 0.95, span * 1.45).multiplyScalar(
      bare ? 0.62 : 1,
    );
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
      labels.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      fitCamera(w / h);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(box);

    // ---- Measuring tool ----------------------------------------------------------------------------
    const radius = THREE.MathUtils.clamp(span * 0.006, 0.05, 0.2);
    const tool = new THREE.Group();
    const measured = new THREE.Group(); // finished measurements (rebuilt from props)
    scene.add(tool, measured);
    const hover = marker(radius, overlayMaterial(accent, 0.55));
    const start = marker(radius, overlayMaterial(accent));
    const rubber = segment(new THREE.Vector3(), new THREE.Vector3(), accent);
    const live = label('', LIVE_LABEL);
    hover.visible = start.visible = rubber.visible = live.visible = false;
    tool.add(hover, start, rubber, live);
    let pending: THREE.Vector3 | null = null;

    const cancel = () => {
      pending = null;
      start.visible = rubber.visible = live.visible = false;
    };
    kitRef.current = { group: measured, radius, color: accent, cancel };

    const ray = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const aim = (ev: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      pointer.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(pointer, camera);
      return r;
    };
    const facetAt = (ev: PointerEvent) => {
      aim(ev);
      const hit = ray.intersectObjects([...built.facetMeshes.values()], false)[0];
      return (hit?.object.userData.facetId as string | undefined) ?? null;
    };
    /** Point under the pointer: a nearby corner (snap), else the surface hit (roof, wall or ground). */
    const pointAt = (ev: PointerEvent): THREE.Vector3 | null => {
      const r = aim(ev);
      const mx = ev.clientX - r.left;
      const my = ev.clientY - r.top;
      let best: THREE.Vector3 | null = null;
      let bestPx = SNAP_PX;
      const ndc = new THREE.Vector3();
      for (const v of built.snapPoints) {
        ndc.copy(v).project(camera);
        if (ndc.z > 1) continue; // behind the camera
        const px = Math.hypot(((ndc.x + 1) / 2) * r.width - mx, ((1 - ndc.y) / 2) * r.height - my);
        if (px < bestPx) {
          bestPx = px;
          best = v;
        }
      }
      if (best) return best.clone();
      const targets: THREE.Object3D[] = [...built.facetMeshes.values(), ground];
      if (built.walls.visible) targets.push(...built.walls.children);
      return ray.intersectObjects(targets, false)[0]?.point.clone() ?? null;
    };
    const setRubber = (to: THREE.Vector3) => {
      if (!pending) return;
      rubber.geometry.setFromPoints([pending, to]);
      rubber.geometry.attributes.position!.needsUpdate = true;
      rubber.geometry.computeBoundingSphere();
      live.position.copy(pending).add(to).multiplyScalar(0.5);
      live.element.textContent = formatLength(pending.distanceTo(to));
      rubber.visible = live.visible = true;
    };

    // Click (not drag): select a facet, or place a measuring point.
    let down: { x: number; y: number } | null = null;
    const onDown = (ev: PointerEvent) => {
      down = { x: ev.clientX, y: ev.clientY };
    };
    const onUp = (ev: PointerEvent) => {
      const click = down && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 5;
      down = null;
      if (!click) return;
      if (!measureModeRef.current) {
        const id = facetAt(ev);
        if (id) onSelectRef.current(id);
        return;
      }
      const p = pointAt(ev);
      if (!p) return;
      if (!pending) {
        pending = p;
        start.position.copy(p);
        start.visible = true;
      } else {
        onMeasureRef.current?.(toVec3(pending), toVec3(p));
        cancel();
      }
    };
    const onMove = (ev: PointerEvent) => {
      if (down) return;
      if (!measureModeRef.current) {
        hover.visible = false;
        renderer.domElement.style.cursor = facetAt(ev) ? 'pointer' : 'grab';
        return;
      }
      renderer.domElement.style.cursor = 'crosshair';
      const p = pointAt(ev);
      hover.visible = !!p;
      if (p) {
        hover.position.copy(p);
        setRubber(p);
      }
    };
    const onLeave = () => {
      hover.visible = false;
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && pending) cancel();
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerleave', onLeave);
    window.addEventListener('keydown', onKey);

    let frame = 0;
    const loop = () => {
      controls.update();
      renderer.render(scene, camera);
      labels.render(scene, camera);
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
      renderer.domElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('keydown', onKey);
      controls.dispose();
      scene.remove(tool, measured); // CSS2D labels leave the DOM on removal
      disposeObject(scene);
      disposeObject(tool);
      disposeObject(measured);
      renderer.dispose();
      renderer.domElement.remove();
      labels.domElement.remove();
      builtRef.current = null;
      kitRef.current = null;
      setReady(false);
    };
  }, [measurement, layout, bare]);

  // Selection colour.
  useEffect(() => {
    const built = builtRef.current;
    if (!built) return;
    const accent = tokenHex('accent', 0xee7623);
    for (const [id, mesh] of built.facetMeshes) {
      (mesh.material as THREE.MeshStandardMaterial).color.setHex(
        id === selectedFacetId ? accent : (facetTints?.[id] ?? (mesh.userData.baseColor as number)),
      );
    }
  }, [selectedFacetId, ready, facetTints]);

  // Layer visibility.
  useEffect(() => {
    const built = builtRef.current;
    if (!built) return;
    built.walls.visible = layers.walls;
    built.panels.visible = layers.panels;
    built.edges.visible = layers.edges;
  }, [layers.walls, layers.panels, layers.edges, ready]);

  // Measuring on/off: a half-made measurement is dropped when the tool is switched off.
  useEffect(() => {
    measureModeRef.current = measureMode;
    if (!measureMode) kitRef.current?.cancel();
  }, [measureMode, ready]);

  // Finished measurements: endpoints, line and "n · length" label.
  useEffect(() => {
    const kit = kitRef.current;
    if (!kit) return;
    const old = [...kit.group.children];
    kit.group.remove(...old); // CSS2D labels leave the DOM on removal
    old.forEach(disposeObject);
    measurements.forEach((ms, i) => {
      const a = new THREE.Vector3(...ms.a);
      const b = new THREE.Vector3(...ms.b);
      const mat = overlayMaterial(kit.color);
      const ma = marker(kit.radius, mat);
      const mb = marker(kit.radius, mat);
      ma.position.copy(a);
      mb.position.copy(b);
      const tag = label(`${i + 1} · ${formatLength(measureParts(ms.a, ms.b).total)}`, LABEL);
      tag.position.copy(a).add(b).multiplyScalar(0.5);
      kit.group.add(ma, mb, segment(a, b, kit.color), tag);
    });
  }, [measurements, ready]);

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
      className={cn('relative cursor-grab', className)}
      role="img"
      aria-label={t('label')}
      data-testid="roof-3d"
    />
  );
}

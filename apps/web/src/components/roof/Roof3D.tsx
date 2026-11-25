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
import type { FacadeAppearance, FacadeOpening, FacadeShelter } from '@/features/customer/facade';
import {
  buildRoofShell,
  ontoWallLine,
  type ShellFacetIn,
  type ShellVertex,
} from '@/features/customer/roof-shell';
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
import { coverPosts, isCoverFacet } from './cover-posts';
import { overhangsByEdge } from './overhangs';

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

/** Planner: an area being marked or measured (world coordinates, metres). */
export interface Polygon3D {
  id: string;
  points: readonly Vec3[];
  closed: boolean;
  label?: string | null;
  saved?: boolean;
}

/** Planner: gutters along eave edges and downpipes at [lon, lat, eave height]. */
export interface GutterDraw {
  edgeIds: readonly string[];
  /** Eaves that can be picked; shown thin while picking. */
  pickable: readonly string[];
  showPickable: boolean;
  color: string;
  radius: number;
  boxy: boolean;
  downpipes: readonly (readonly [number, number, number])[];
}

export type PointSurface = 'roof' | 'wall' | 'ground';

export interface Roof3DProps {
  measurement: RoofShape;
  layout?: PanelSet | null;
  selectedFacetId: string | null;
  onSelectFacet: (id: string) => void;
  layers: Roof3DLayers;
  /** Clicks place measuring points instead of selecting facets. */
  measureMode?: boolean;
  /**
   * What measuring points land on: `roof` (default: roof, walls and ground, snapping to roof corners)
   * or `facade` (walls only, snapping to wall corners and the corners of windows and doors).
   */
  measureSurface?: 'roof' | 'facade';
  measurements?: readonly Measure3D[];
  onMeasure?: (a: Vec3, b: Vec3) => void;
  /** CC-9: facet colours for the AI review's remarks (shaded, does not match the photo). */
  facetTints?: Readonly<Record<string, number>>;
  /** Photo reading for this request. Colours the shell and adds openings and a porch. */
  appearance?: FacadeAppearance | null;
  /** Hero use: no ground disc or north arrow (only a soft shadow), slowly turning, no zoom. */
  bare?: boolean;
  /** Planner: surfaces shown as highlighted (several at once). */
  highlightFacetIds?: readonly string[];
  /** Planner: roof covering colour of the sloped surfaces (flat ones keep theirs) and the panel colour. */
  roofColor?: string | null;
  panelColor?: string | null;
  /** Planner: every click gives one point (area measuring); `polygons` draws the shapes. */
  pointMode?: boolean;
  onPoint?: (p: Vec3, surface: PointSurface) => void;
  polygons?: readonly Polygon3D[];
  /** Planner: gutters and downpipes; with `edgePickMode` a click picks the nearest eave instead. */
  gutters?: GutterDraw | null;
  edgePickMode?: boolean;
  onPickEdge?: (edgeId: string) => void;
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

/** Planner highlight (House X light yellow-green). */
const HIGHLIGHT = 0xeef173;
const HIGHLIGHT_CSS = '#eef173';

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
  panelMat: THREE.MeshStandardMaterial;
  /** Ends of every contract edge in world coordinates, for gutters and picking. */
  edgeWorld: Map<string, [THREE.Vector3, THREE.Vector3]>;
  /** [lon, lat] + height → world point. */
  toWorldLL: (c: readonly number[], h: number) => THREE.Vector3;
  edges: THREE.Group;
  obstacles: THREE.Group;
  /** Roof corners and the wall foot under each, for snapping measuring points. */
  snapPoints: THREE.Vector3[];
  /** Facade measuring: wall corners (eave and ground) and the corners of every window and door. */
  facadeSnapPoints: THREE.Vector3[];
}

/** World coordinates: x east, y up, z south (north = −z). */
function hexColor(value: string | undefined, fallback: number): number {
  const match = /^#([0-9a-f]{6})$/i.exec(value ?? '');
  return match ? Number.parseInt(match[1]!, 16) : fallback;
}

type GroundSample = { x: number; z: number; h: number };

/** CC-15: the ground's height along the walls that give one (both ends and the middle of each). */
export function terrainSamples(
  appearance: FacadeAppearance | null | undefined,
  toWorldLL: (c: readonly number[], h: number) => THREE.Vector3,
): GroundSample[] {
  const walls = (appearance?.walls ?? []).filter((w) => typeof w.groundM === 'number');
  if (!walls.some((w) => Math.abs(w.groundM!) > 0.05)) return [];
  return walls.flatMap((w) => {
    const mid = [(w.start[0]! + w.end[0]!) / 2, (w.start[1]! + w.end[1]!) / 2];
    return [w.start, w.end, mid].map((c) => {
      const p = toWorldLL(c, 0);
      return { x: p.x, z: p.z, h: w.groundM! };
    });
  });
}

/**
 * A round ground whose height near the house follows the samples (inverse-distance weighting) and
 * levels out to their mean further away, so the plot does not end in a cliff.
 */
export function terrainGeometry(
  center: THREE.Vector3,
  radius: number,
  samples: readonly GroundSample[],
): THREE.BufferGeometry {
  const mean = samples.reduce((s, p) => s + p.h, 0) / samples.length;
  const reach = Math.max(8, ...samples.map((p) => Math.hypot(p.x - center.x, p.z - center.z) * 1.6));
  const heightAt = (x: number, z: number) => {
    let num = 0;
    let den = 0;
    for (const p of samples) {
      const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d2 < 1e-4) return p.h;
      const w = 1 / d2;
      num += w * p.h;
      den += w;
    }
    const near = num / den;
    const t = Math.min(1, Math.hypot(x - center.x, z - center.z) / reach);
    return near + (mean - near) * t * t;
  };
  const rings = 40;
  const segments = 72;
  const positions: number[] = [center.x, heightAt(center.x, center.z) - 0.01, center.z];
  for (let r = 1; r <= rings; r++) {
    const rr = radius * (r / rings) ** 1.6; // denser near the house
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const x = center.x + rr * Math.cos(a);
      const z = center.z + rr * Math.sin(a);
      positions.push(x, heightAt(x, z) - 0.01, z);
    }
  }
  const index: number[] = [];
  for (let s = 0; s < segments; s++) index.push(0, 1 + ((s + 1) % segments), 1 + s);
  for (let r = 1; r < rings; r++) {
    const a0 = 1 + (r - 1) * segments;
    const b0 = 1 + r * segments;
    for (let s = 0; s < segments; s++) {
      const s1 = (s + 1) % segments;
      index.push(a0 + s, a0 + s1, b0 + s, a0 + s1, b0 + s1, b0 + s);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(index);
  geom.computeVertexNormals();
  return geom;
}

/** Windows and doors on a vertical wall, just outside the face. */
function addOpenings(
  group: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  ha: number,
  hb: number,
  openings: readonly FacadeOpening[],
  center: THREE.Vector3,
  materials: { glass: THREE.Material; door: THREE.Material; frame: THREE.Material },
  /** Facade measuring: the corners of every window and door on the wall face. */
  onCorner?: (corner: THREE.Vector3) => void,
) {
  const horiz = new THREE.Vector3(b.x - a.x, 0, b.z - a.z);
  const len = horiz.length();
  if (len < 0.2 || openings.length === 0) return;
  horiz.multiplyScalar(1 / len);
  const out = new THREE.Vector3(-horiz.z, 0, horiz.x);
  if (out.dot(a.clone().lerp(b, 0.5).sub(center)) < 0) out.negate();
  const avgH = Math.max(0.4, (ha + hb) / 2);
  const yaw = Math.atan2(-horiz.z, horiz.x);
  for (const opening of openings) {
    if (opening.gable) {
      const highFirst = ha >= hb;
      const pos = a.clone().lerp(b, highFirst ? 0.04 : 0.96);
      const top = Math.max(ha, hb);
      const w = Math.min(0.9, Math.max(0.45, opening.width * len));
      pos.y = top * 0.62;
      pos.addScaledVector(out, 0.08);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w, w, 0.05), materials.frame);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, w * 0.72, 0.03), materials.glass);
      frame.rotation.order = leaf.rotation.order = 'YXZ';
      frame.rotation.y = leaf.rotation.y = yaw;
      frame.rotation.z = leaf.rotation.z = Math.PI / 4;
      frame.position.copy(pos);
      leaf.position.copy(pos).addScaledVector(out, 0.02);
      group.add(frame, leaf);
      continue;
    }
    const w = Math.min(opening.width, 0.95) * len;
    const h = Math.min(opening.height, 0.95) * avgH;
    // a door at the top of steps (a raised ground floor) keeps its sill; most doors have none
    const sill = opening.sill * avgH;
    const pos = a.clone().lerp(b, opening.centerAlong);
    pos.y = sill + h / 2;
    pos.addScaledVector(out, 0.06);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, h + 0.1, 0.05), materials.frame);
    const leaf = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(0.05, w - 0.08), Math.max(0.05, h - 0.08), 0.03),
      opening.kind === 'door' ? materials.door : materials.glass,
    );
    frame.rotation.y = leaf.rotation.y = yaw;
    frame.position.copy(pos);
    leaf.position.copy(pos).addScaledVector(out, 0.02);
    frame.userData.opening = true;
    leaf.userData.opening = true;
    group.add(frame, leaf);
    if (onCorner) {
      for (const sx of [-0.5, 0.5])
        for (const sy of [-0.5, 0.5])
          onCorner(
            pos
              .clone()
              .addScaledVector(horiz, sx * w)
              .add(new THREE.Vector3(0, sy * h, 0)),
          );
    }
  }
}

/**
 * Veranda under the existing roof. The roof edge stays put. The wall steps back,
 * and posts plus a rail stand on the eave line. No extra roof outside the house.
 */
function addPorchUnderRoof(
  group: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  ha: number,
  hb: number,
  shelter: FacadeShelter,
  center: THREE.Vector3,
  postMaterial: THREE.Material,
  railMaterial: THREE.Material,
  deckMaterial: THREE.Material,
): { innerA: THREE.Vector3; innerB: THREE.Vector3 } | null {
  const horiz = new THREE.Vector3(b.x - a.x, 0, b.z - a.z);
  const len = horiz.length();
  if (len < 0.2 || shelter.depthM < 0.2) return null;
  horiz.multiplyScalar(1 / len);
  const out = new THREE.Vector3(-horiz.z, 0, horiz.x);
  if (out.dot(a.clone().lerp(b, 0.5).sub(center)) < 0) out.negate();
  const start = Math.max(0, shelter.centerAlong - shelter.width / 2);
  const end = Math.min(1, shelter.centerAlong + shelter.width / 2);
  const outer0 = a.clone().lerp(b, start);
  const outer1 = a.clone().lerp(b, end);
  const inner0 = outer0.clone().addScaledVector(out, -shelter.depthM);
  const inner1 = outer1.clone().addScaledVector(out, -shelter.depthM);
  const deck = new THREE.BufferGeometry().setFromPoints([
    outer0.clone().setY(0.04),
    outer1.clone().setY(0.04),
    inner1.clone().setY(0.04),
    outer0.clone().setY(0.04),
    inner1.clone().setY(0.04),
    inner0.clone().setY(0.04),
  ]);
  deck.computeVertexNormals();
  const floor = new THREE.Mesh(deck, deckMaterial);
  floor.receiveShadow = true;
  group.add(floor);
  const count = Math.max(1, Math.round(outer0.distanceTo(outer1) / 2.2));
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const foot = outer0.clone().lerp(outer1, t);
    const h = Math.max(0.4, ha + (hb - ha) * (start + (end - start) * t));
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.14), postMaterial);
    post.position.set(foot.x, h / 2, foot.z);
    post.castShadow = true;
    group.add(post);
  }
  const rail = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(0.2, outer0.distanceTo(outer1) - 0.2), 0.08, 0.08),
    railMaterial,
  );
  rail.position.copy(outer0).lerp(outer1, 0.5);
  rail.position.y = 0.9;
  rail.rotation.y = Math.atan2(-(outer1.z - outer0.z), outer1.x - outer0.x);
  group.add(rail);
  return {
    innerA: a.clone().addScaledVector(out, -shelter.depthM),
    innerB: b.clone().addScaledVector(out, -shelter.depthM),
  };
}

/** A small canopy that does project past the wall, such as the entrance porch on a gable. */
function addShelter(
  group: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  shelter: FacadeShelter,
  center: THREE.Vector3,
  material: THREE.Material,
  postMaterial: THREE.Material,
  railMaterial: THREE.Material,
) {
  const horiz = new THREE.Vector3(b.x - a.x, 0, b.z - a.z);
  const len = horiz.length();
  if (len < 0.2 || shelter.depthM < 0.2) return;
  horiz.multiplyScalar(1 / len);
  const out = new THREE.Vector3(-horiz.z, 0, horiz.x);
  if (out.dot(a.clone().lerp(b, 0.5).sub(center)) < 0) out.negate();
  const start = Math.max(0, shelter.centerAlong - shelter.width / 2);
  const end = Math.min(1, shelter.centerAlong + shelter.width / 2);
  const y = Math.max(0.4, shelter.heightM);
  const inner0 = a.clone().lerp(b, start);
  const inner1 = a.clone().lerp(b, end);
  inner0.y = inner1.y = y;
  const outer0 = inner0.clone().addScaledVector(out, shelter.depthM);
  const outer1 = inner1.clone().addScaledVector(out, shelter.depthM);
  const rise = 0.75;
  const midOuter = outer0.clone().lerp(outer1, 0.5);
  const midInner = inner0.clone().lerp(inner1, 0.5);
  midOuter.y += rise;
  midInner.y += rise;
  const geom = new THREE.BufferGeometry().setFromPoints([
    outer0,
    midOuter,
    midInner,
    outer0,
    midInner,
    inner0,
    midOuter,
    outer1,
    inner1,
    midOuter,
    inner1,
    midInner,
    outer0,
    inner0,
    midInner,
    outer0,
    midInner,
    midOuter,
    midOuter,
    midInner,
    inner1,
    midOuter,
    inner1,
    outer1,
  ]);
  geom.computeVertexNormals();
  const slab = new THREE.Mesh(geom, material);
  slab.castShadow = slab.receiveShadow = true;
  group.add(slab);
  const count = Math.max(1, Math.round(outer0.distanceTo(outer1) / 2.2));
  for (let i = 0; i <= count; i++) {
    const foot = outer0.clone().lerp(outer1, i / count);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, y, 0.14), postMaterial);
    post.position.set(foot.x, y / 2, foot.z);
    post.castShadow = true;
    group.add(post);
  }
  const span = Math.max(0.2, outer0.distanceTo(outer1) - 0.16);
  const yaw = Math.atan2(-(outer1.z - outer0.z), outer1.x - outer0.x);
  for (const railY of [0.45, 0.95]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(span, 0.08, 0.08), railMaterial);
    rail.position.copy(outer0).lerp(outer1, 0.5);
    rail.position.y = railY;
    rail.rotation.y = yaw;
    group.add(rail);
  }
}

function buildRoof(
  m: RoofShape,
  layout: PanelSet | null | undefined,
  scene: THREE.Scene,
  appearance?: FacadeAppearance | null,
): Built {
  const project = measurementProjection(m);
  const heightAt = heightLookup(m);
  const toWorld = ([x, y]: XY, h: number) => new THREE.Vector3(x, h, -y);

  const facetMeshes = new Map<string, THREE.Mesh>();
  const segKey = (a: readonly number[], b: readonly number[]) =>
    [vertexKey(a), vertexKey(b)].sort().join('|');
  const snap = new Map<string, THREE.Vector3>();
  const addSnap = (v: THREE.Vector3) => snap.set(`${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`, v);
  const facadeSnap = new Map<string, THREE.Vector3>();
  const addFacadeSnap = (v: THREE.Vector3) =>
    facadeSnap.set(`${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`, v);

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
    const roofHex = appearance?.roofColor
      ? hexColor(appearance.roofColor, COLORS.roof)
      : f.orientation === 'FLAT'
        ? COLORS.flat
        : COLORS.roof;
    const mesh = new THREE.Mesh(
      geom,
      new THREE.MeshStandardMaterial({
        color: roofHex,
        roughness: 0.85,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    );
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.facetId = f.id;
    mesh.userData.flat = f.orientation === 'FLAT';
    mesh.userData.baseColor = roofHex;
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
  const wallHex = appearance?.wallColor ? hexColor(appearance.wallColor, COLORS.wall) : COLORS.wall;
  const wallMat = new THREE.MeshStandardMaterial({
    color: wallHex,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  const dressing = {
    glass: new THREE.MeshStandardMaterial({ color: 0x1a2428, roughness: 0.15 }),
    door: new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.7 }),
    frame: new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.55 }),
  };
  const shelterMat = new THREE.MeshStandardMaterial({
    color: appearance?.roofColor ? hexColor(appearance.roofColor, COLORS.roof) : COLORS.roof,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.85 });
  const byEdge = new Map<string, FacadeAppearance['walls'][number]>();
  for (const wall of appearance?.walls ?? []) {
    byEdge.set([vertexKey(wall.start), vertexKey(wall.end)].sort().join('|'), wall);
  }
  const sheltersByEdge = new Map<string, FacadeShelter[]>();
  for (const shelter of appearance?.shelters ?? []) {
    const list = sheltersByEdge.get(shelter.edgeKey) ?? [];
    list.push(shelter);
    sheltersByEdge.set(shelter.edgeKey, list);
  }
  type Span = { a: XY; b: XY; ha: number; hb: number; ka: string; kb: string; facet: string };
  const spans = new Map<string, Span[]>();
  const shellFacets: ShellFacetIn[] = [];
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
        ka: vertexKey(ring[i]!),
        kb: vertexKey(ring[i + 1]!),
        facet: f.id,
      });
      spans.set(key, list);
    }
    shellFacets.push({
      id: f.id,
      ring: ring.slice(0, -1).map((c, i) => {
        const [x, y] = project(c);
        return { key: vertexKey(c), x, y, z: heights[i] ?? 0 };
      }),
    });
  }
  // The LOD2 outline is the roof's outer edge: the walls stand in from it by each edge's eave overhang
  // (§3.7, CC-16) and reach up to the roof's underside there. The roof itself stays where it is.
  const shell = buildRoofShell(
    shellFacets,
    m.edges.flatMap((e) => {
      const c = e.line.coordinates;
      const a = c[0];
      const b = c[c.length - 1];
      return a && b ? [{ type: e.type, a: vertexKey(a), b: vertexKey(b) }] : [];
    }),
    0,
    overhangsByEdge(m.edges, m.facets, appearance),
  );
  const movedApex = new Map<string, ShellVertex>(shell.gables.map((g) => [g.apex.key, g.apex]));
  const inset = (span: Span): Span => {
    const wa = shell.walls.get(span.ka) ?? movedApex.get(span.ka);
    const wb = shell.walls.get(span.kb) ?? movedApex.get(span.kb);
    return {
      ...span,
      a: wa ? [wa.x, wa.y] : span.a,
      b: wb ? [wb.x, wb.y] : span.b,
      ha: wa ? wa.z : span.ha,
      hb: wb ? wb.z : span.hb,
    };
  };
  // A wall with its own colour (CC-13), e.g. a black entrance volume between light walls.
  const wallMats = new Map<string, THREE.MeshStandardMaterial>();
  const wallMatOf = (color: string | undefined) => {
    if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return wallMat;
    let mat = wallMats.get(color);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: hexColor(color, wallHex),
        roughness: 0.95,
        side: THREE.DoubleSide,
      });
      wallMats.set(color, mat);
    }
    return mat;
  };
  // A shelter is the roof itself (a veranda or carport under it) when it spans most of the wall or sits at
  // the roof edge's height; otherwise it is a small canopy that projects past the wall (CC-13).
  const isPorch = (shelter: FacadeShelter, ha: number, hb: number) =>
    shelter.depthM >= 0.2 && (shelter.width >= 0.7 || Math.abs(shelter.heightM - (ha + hb) / 2) <= 0.3);
  const spanOf = (shelter: FacadeShelter) => {
    const start = Math.max(0, shelter.centerAlong - shelter.width / 2);
    const end = Math.min(1, shelter.centerAlong + shelter.width / 2);
    return { start: start < 0.08 ? 0 : start, end: end > 0.92 ? 1 : end };
  };
  const addWall = (
    a: XY,
    b: XY,
    a0: number,
    b0: number,
    a1: number,
    b1: number,
    material: THREE.Material = wallMat,
  ) => {
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05) return;
    const g = new THREE.BufferGeometry().setFromPoints([
      toWorld(a, a0),
      toWorld(b, b0),
      toWorld(b, b1),
      toWorld(a, a0),
      toWorld(b, b1),
      toWorld(a, a1),
    ]);
    g.computeVertexNormals();
    const wall = new THREE.Mesh(g, material);
    wall.castShadow = wall.receiveShadow = true;
    walls.add(wall);
    for (const v of [toWorld(a, a1), toWorld(b, b1)]) addFacadeSnap(v);
    if (a0 > 0.05 || b0 > 0.05) for (const v of [toWorld(a, a0), toWorld(b, b0)]) addFacadeSnap(v);
  };
  let cx = 0;
  let cz = 0;
  let samples = 0;
  for (const list of spans.values()) {
    const p = list[0]!.a;
    cx += p[0];
    cz -= p[1];
    samples += 1;
  }
  const center = new THREE.Vector3(samples ? cx / samples : 0, 0, samples ? cz / samples : 0);
  // Both short ends of a veranda are open. Record the eave corners so the gable
  // walls stop at the inset wall instead of closing those ends.
  const openEnds: { outer: THREE.Vector3; depth: number }[] = [];
  for (const [key, list] of spans) {
    if (list.length !== 1) continue;
    const edge = list[0]!;
    const a = toWorld(edge.a, 0);
    const b = toWorld(edge.b, 0);
    if (Math.hypot(b.x - a.x, b.z - a.z) < 0.2) continue;
    for (const porch of sheltersByEdge.get(key) ?? []) {
      if (!isPorch(porch, edge.ha, edge.hb)) continue;
      const { start, end } = spanOf(porch);
      openEnds.push(
        { outer: a.clone().lerp(b, start), depth: porch.depthM },
        { outer: a.clone().lerp(b, end), depth: porch.depthM },
      );
    }
  }
  const addEndRail = (outer: THREE.Vector3, inner: THREE.Vector3) => {
    const len = Math.hypot(inner.x - outer.x, inner.z - outer.z);
    if (len < 0.25) return;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.2, len - 0.12), 0.08, 0.08), dressing.frame);
    rail.position.copy(outer).lerp(inner, 0.5);
    rail.position.y = 0.9;
    rail.rotation.y = Math.atan2(-(inner.z - outer.z), inner.x - outer.x);
    walls.add(rail);
  };
  const clipOpenEnd = (a: THREE.Vector3, b: THREE.Vector3, ha: number, hb: number, maxCut = Infinity) => {
    let A = a;
    let B = b;
    let Ha = ha;
    let Hb = hb;
    const span = Math.hypot(B.x - A.x, B.z - A.z);
    if (span < 0.4) return { a: A, b: B, ha: Ha, hb: Hb };
    for (const end of openEnds) {
      // A short end wall no longer than the veranda is deep is open all the way; a gable keeps half.
      const whole = span <= end.depth * 1.15;
      const cut = whole ? Math.min(span, maxCut) : Math.min(end.depth, span * 0.46, maxCut);
      if (cut < 0.3) continue;
      const da = Math.hypot(A.x - end.outer.x, A.z - end.outer.z);
      const db = Math.hypot(B.x - end.outer.x, B.z - end.outer.z);
      if (da < 0.75 && da <= db) {
        const t = cut / span;
        const inner = A.clone().lerp(B, t);
        addEndRail(A, inner);
        A = inner;
        Ha = Ha + (Hb - Ha) * t;
      } else if (db < 0.75) {
        const t = cut / span;
        const inner = B.clone().lerp(A, t);
        addEndRail(B, inner);
        B = inner;
        Hb = Hb + (Ha - Hb) * t;
      }
    }
    return { a: A, b: B, ha: Ha, hb: Hb };
  };
  // The diamond sits in the middle of the whole gable, under the ridge. One rake
  // is only half of that triangle, so a fraction along it lands on one side.
  const addGableDiamond = (footA: THREE.Vector3, footB: THREE.Vector3, ha: number, hb: number) => {
    const ridgeIsB = hb > ha + 0.2;
    const ridgeIsA = ha > hb + 0.2;
    if (!ridgeIsA && !ridgeIsB) return;
    const foot = ridgeIsB ? footA : footB;
    const ridge = (ridgeIsB ? footB : footA).clone();
    const ridgeH = Math.max(ha, hb);
    ridge.y = ridgeH;
    let other: THREE.Vector3 | null = null;
    for (const list of spans.values()) {
      if (list.length !== 1) continue;
      const edge = list[0]!;
      const sa = toWorld(edge.a, 0);
      const sb = toWorld(edge.b, 0);
      const da = Math.hypot(sa.x - ridge.x, sa.z - ridge.z);
      const db = Math.hypot(sb.x - ridge.x, sb.z - ridge.z);
      if (da > 0.3 && db > 0.3) continue;
      const far = da <= db ? sb : sa;
      if (Math.hypot(far.x - foot.x, far.z - foot.z) < 0.4) continue;
      const farH = da <= db ? edge.hb : edge.ha;
      if (farH > ridgeH - 0.5) continue;
      other = far;
      break;
    }
    const base = other
      ? foot.clone().lerp(other, 0.5)
      : foot.clone().lerp(new THREE.Vector3(ridge.x, 0, ridge.z), 0.5);
    const pos = new THREE.Vector3(ridge.x, 0, ridge.z).lerp(base, 0.02);
    pos.y = ridgeH * 0.7;
    const along = other
      ? new THREE.Vector3(other.x - foot.x, 0, other.z - foot.z)
      : new THREE.Vector3(footB.x - footA.x, 0, footB.z - footA.z);
    if (along.lengthSq() < 1e-4) return;
    along.normalize();
    const out = new THREE.Vector3(-along.z, 0, along.x);
    if (out.dot(pos.clone().sub(center)) < 0) out.negate();
    pos.addScaledVector(out, 0.08);
    const yaw = Math.atan2(-along.z, along.x);
    const w = 0.72;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w, w, 0.05), dressing.frame);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, w * 0.7, 0.03), dressing.glass);
    frame.rotation.order = leaf.rotation.order = 'YXZ';
    frame.rotation.y = leaf.rotation.y = yaw;
    frame.rotation.z = leaf.rotation.z = Math.PI / 4;
    frame.position.copy(pos);
    leaf.position.copy(pos).addScaledVector(out, 0.02);
    walls.add(frame, leaf);
  };
  for (const [key, list] of spans) {
    // a cover (carport, boat shelter) stands on posts: no wall under it
    if (list.every((s) => isCoverFacet(s.facet))) continue;
    const first = list.length === 1 ? inset(list[0]!) : list[0]!;
    if (list.length === 1) {
      const spec = byEdge.get(key);
      const footA = toWorld(first.a, 0);
      const footB = toWorld(first.b, 0);
      // openings keep the outline edge's metres and heights (facade fractions are of it), on the wall
      const outline = list[0]!;
      const onWall = (p: XY) => {
        const q = ontoWallLine(
          { x: p[0], y: p[1] },
          { x: first.a[0], y: first.a[1] },
          { x: first.b[0], y: first.b[1] },
        );
        return toWorld([q.x, q.y], 0);
      };
      const openA = onWall(outline.a);
      const openB = onWall(outline.b);
      const groundM = Math.max(0, spec?.groundM ?? 0);
      addFacadeSnap(toWorld(first.a, groundM));
      addFacadeSnap(toWorld(first.b, groundM));
      const shelters = sheltersByEdge.get(key) ?? [];
      const material = wallMatOf(spec?.color);
      const porches = shelters
        .filter((shelter) => isPorch(shelter, first.ha, first.hb))
        .sort((p, q) => spanOf(p).start - spanOf(q).start);
      const heightAt = (t: number) => first.ha + (first.hb - first.ha) * t;
      const xy = (v: THREE.Vector3): XY => [v.x, -v.z];
      let placed: { innerA: THREE.Vector3; innerB: THREE.Vector3 } | null = null;
      for (const porch of porches) {
        placed =
          addPorchUnderRoof(
            walls,
            footA,
            footB,
            first.ha,
            first.hb,
            porch,
            center,
            material,
            dressing.frame,
            deckMat,
          ) ?? placed;
      }
      if (placed) {
        // The wall steps back under each veranda and stays on the roof edge between them; a short side
        // wall joins the two where a veranda starts or ends along the wall.
        const { innerA, innerB } = placed;
        const outer = (t: number) => footA.clone().lerp(footB, t);
        const inner = (t: number) => innerA.clone().lerp(innerB, t);
        let t = 0;
        for (const porch of porches) {
          const { start, end } = spanOf(porch);
          const from = Math.max(start, t);
          if (start > t)
            addWall(xy(outer(t)), xy(outer(start)), 0, 0, heightAt(t), heightAt(start), material);
          if (from > 0)
            addWall(xy(outer(from)), xy(inner(from)), 0, 0, heightAt(from), heightAt(from), material);
          if (end > from)
            addWall(xy(inner(from)), xy(inner(end)), 0, 0, heightAt(from), heightAt(end), material);
          if (end < 1) addWall(xy(outer(end)), xy(inner(end)), 0, 0, heightAt(end), heightAt(end), material);
          t = Math.max(t, end);
        }
        if (t < 1) addWall(xy(outer(t)), xy(outer(1)), 0, 0, heightAt(t), first.hb, material);
        const sheltered = (opening: FacadeOpening) =>
          porches.some((porch) => {
            const { start, end } = spanOf(porch);
            return opening.centerAlong >= start && opening.centerAlong <= end;
          });
        const openings = (spec?.openings ?? []).filter((opening) => !opening.gable);
        const under = openings.filter(sheltered);
        const front = openings.filter((opening) => !sheltered(opening));
        if (under.length > 0)
          addOpenings(walls, innerA, innerB, first.ha, first.hb, under, center, dressing, addFacadeSnap);
        if (front.length > 0)
          addOpenings(walls, openA, openB, outline.ha, outline.hb, front, center, dressing, addFacadeSnap);
      } else {
        // An open veranda end stops at an entrance canopy on the same wall: the wall under it stays.
        const span = Math.hypot(footB.x - footA.x, footB.z - footA.z);
        const maxCut = shelters
          .filter((shelter) => !porches.includes(shelter))
          .reduce((cut, shelter) => {
            const start = Math.max(0, shelter.centerAlong - shelter.width / 2);
            const end = Math.min(1, shelter.centerAlong + shelter.width / 2);
            return Math.min(cut, Math.max(0.9, span * Math.min(start, 1 - end)));
          }, Infinity);
        const clipped = clipOpenEnd(footA, footB, first.ha, first.hb, maxCut);
        addWall(xy(clipped.a), xy(clipped.b), 0, 0, clipped.ha, clipped.hb, material);
        const openings = spec?.openings ?? [];
        const plain = openings.filter((opening) => !opening.gable);
        if (plain.length > 0)
          addOpenings(walls, openA, openB, outline.ha, outline.hb, plain, center, dressing, addFacadeSnap);
        if (openings.some((opening) => opening.gable)) addGableDiamond(footA, footB, first.ha, first.hb);
      }
      for (const shelter of shelters) {
        if (porches.includes(shelter)) continue;
        addShelter(walls, footA, footB, shelter, center, shelterMat, dressing.frame, dressing.frame);
      }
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
  // Covers: posts along their free edges, up to the roof's underside
  const houseSegments = [...spans.values()]
    .filter((list) => list.length === 1 && !isCoverFacet(list[0]!.facet))
    .map((list) => [list[0]!.a, list[0]!.b] as [XY, XY]);
  for (const f of m.facets) {
    if (!isCoverFacet(f.id)) continue;
    const ring = outerRing(f.polygon);
    const pts2 = ring.slice(0, -1).map(project);
    const plane = facetPlanes.get(f.id);
    for (const [x, y] of coverPosts(pts2, houseSegments)) {
      const top = plane
        ? Math.abs(plane.normal.y) < 1e-6
          ? plane.point.y
          : plane.point.y -
            (plane.normal.x * (x - plane.point.x) + plane.normal.z * (-y - plane.point.z)) / plane.normal.y
        : 2.4;
      const h = Math.max(0.5, top - 0.08);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.14), dressing.frame);
      post.position.set(x, h / 2, -y);
      post.castShadow = true;
      walls.add(post);
      addFacadeSnap(new THREE.Vector3(x, 0, -y));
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
  const edgeWorld = new Map<string, [THREE.Vector3, THREE.Vector3]>();
  for (const e of m.edges) {
    const pts = e.line.coordinates.map((c) => toWorld(project(c), heightAt(c, e.facetIds) + 0.02));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), edgeMats.get(e.type)!);
    line.computeLineDistances();
    edges.add(line);
    if (pts.length >= 2) edgeWorld.set(e.id, [pts[0]!, pts[pts.length - 1]!]);
  }
  scene.add(edges);

  return {
    facetMeshes,
    walls,
    panels,
    panelMat,
    edgeWorld,
    toWorldLL: (c, h) => toWorld(project(c), h),
    edges,
    obstacles,
    snapPoints: [...snap.values()],
    facadeSnapPoints: [...facadeSnap.values()],
  };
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
  /** Planner overlays, rebuilt from props: marked areas and gutters. */
  polygons: THREE.Group;
  gutters: THREE.Group;
  center: THREE.Vector3;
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
  measureSurface = 'roof',
  measurements = [],
  onMeasure,
  highlightFacetIds,
  roofColor,
  panelColor,
  pointMode = false,
  onPoint,
  polygons,
  gutters,
  edgePickMode = false,
  onPickEdge,
  appearance,
  className,
}: Roof3DProps) {
  const t = useTranslations('common.roof3d');
  const boxRef = useRef<HTMLDivElement>(null);
  const builtRef = useRef<Built | null>(null);
  const kitRef = useRef<MeasureKit | null>(null);
  const onSelectRef = useRef(onSelectFacet);
  const onMeasureRef = useRef(onMeasure);
  const measureModeRef = useRef(measureMode);
  const measureSurfaceRef = useRef(measureSurface);
  measureSurfaceRef.current = measureSurface;
  const pointModeRef = useRef(pointMode);
  const onPointRef = useRef(onPoint);
  const edgePickRef = useRef(edgePickMode);
  const onPickEdgeRef = useRef(onPickEdge);
  const pickableRef = useRef<readonly string[]>(gutters?.pickable ?? []);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelectFacet;
    onMeasureRef.current = onMeasure;
    onPointRef.current = onPoint;
    onPickEdgeRef.current = onPickEdge;
    pointModeRef.current = pointMode;
    edgePickRef.current = edgePickMode;
    pickableRef.current = gutters?.pickable ?? [];
  }, [onSelectFacet, onMeasure, onPoint, onPickEdge, pointMode, edgePickMode, gutters]);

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
    const built = buildRoof(measurement, layout, scene, appearance);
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

    // CC-15: on a sloping plot the walls give the ground's height; the ground follows it near the
    // house and the part of a wall below it stays inside.
    const groundSamples = terrainSamples(appearance, built.toWorldLL);
    const ground = new THREE.Mesh(
      groundSamples.length > 0
        ? terrainGeometry(center, span * 2.2, groundSamples)
        : new THREE.CircleGeometry(span * 2.2, 64),
      bare
        ? new THREE.ShadowMaterial({ opacity: 0.16 })
        : new THREE.MeshStandardMaterial({ color: COLORS.ground, roughness: 1, side: THREE.DoubleSide }),
    );
    if (groundSamples.length === 0) {
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(center.x, -0.01, center.z);
    }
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
    const polys = new THREE.Group();
    const gutterGroup = new THREE.Group();
    scene.add(tool, measured, polys, gutterGroup);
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
    kitRef.current = {
      group: measured,
      polygons: polys,
      gutters: gutterGroup,
      center,
      radius,
      color: accent,
      cancel,
    };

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
    const pointAt = (ev: PointerEvent): THREE.Vector3 | null => pointHit(ev)?.p ?? null;
    const pointHit = (ev: PointerEvent): { p: THREE.Vector3; surface: PointSurface } | null => {
      const r = aim(ev);
      const mx = ev.clientX - r.left;
      const my = ev.clientY - r.top;
      let best: THREE.Vector3 | null = null;
      let bestPx = SNAP_PX;
      const ndc = new THREE.Vector3();
      const facade = measureModeRef.current && measureSurfaceRef.current === 'facade';
      for (const v of facade ? built.facadeSnapPoints : built.snapPoints) {
        ndc.copy(v).project(camera);
        if (ndc.z > 1) continue; // behind the camera
        const px = Math.hypot(((ndc.x + 1) / 2) * r.width - mx, ((1 - ndc.y) / 2) * r.height - my);
        if (px < bestPx) {
          bestPx = px;
          best = v;
        }
      }
      if (best) return { p: best.clone(), surface: facade ? 'wall' : best.y > 0.05 ? 'roof' : 'ground' };
      if (facade) {
        const hit = ray.intersectObjects(built.walls.children, false)[0];
        return hit ? { p: hit.point.clone(), surface: 'wall' } : null;
      }
      const targets: THREE.Object3D[] = [...built.facetMeshes.values(), ground];
      if (built.walls.visible) targets.push(...built.walls.children);
      const hit = ray.intersectObjects(targets, false)[0];
      if (!hit) return null;
      const surface: PointSurface =
        hit.object === ground ? 'ground' : hit.object.userData.facetId ? 'roof' : 'wall';
      return { p: hit.point.clone(), surface };
    };
    /** The pickable eave nearest to the pointer on screen (within 16 px). */
    const edgeAt = (ev: PointerEvent): string | null => {
      const r = aim(ev);
      const mx = ev.clientX - r.left;
      const my = ev.clientY - r.top;
      const screen = (v: THREE.Vector3) => {
        const q = v.clone().project(camera);
        return { x: ((q.x + 1) / 2) * r.width, y: ((1 - q.y) / 2) * r.height, behind: q.z > 1 };
      };
      let best: string | null = null;
      let bestPx = 16;
      for (const id of pickableRef.current) {
        const ends = built.edgeWorld.get(id);
        if (!ends) continue;
        const a = screen(ends[0]);
        const b = screen(ends[1]);
        if (a.behind || b.behind) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((mx - a.x) * dx + (my - a.y) * dy) / (dx * dx + dy * dy || 1)));
        const px = Math.hypot(mx - a.x - t * dx, my - a.y - t * dy);
        if (px < bestPx) {
          bestPx = px;
          best = id;
        }
      }
      return best;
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
      if (edgePickRef.current) {
        const id = edgeAt(ev);
        if (id) onPickEdgeRef.current?.(id);
        return;
      }
      if (pointModeRef.current) {
        const hit = pointHit(ev);
        if (hit) onPointRef.current?.(toVec3(hit.p), hit.surface);
        return;
      }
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
      if (edgePickRef.current) {
        hover.visible = false;
        renderer.domElement.style.cursor = edgeAt(ev) ? 'pointer' : 'grab';
        return;
      }
      if (!measureModeRef.current && !pointModeRef.current) {
        hover.visible = false;
        renderer.domElement.style.cursor = facetAt(ev) ? 'pointer' : 'grab';
        return;
      }
      renderer.domElement.style.cursor = 'crosshair';
      const p = pointAt(ev);
      hover.visible = !!p;
      if (p) {
        hover.position.copy(p);
        if (measureModeRef.current) setRubber(p);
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
      scene.remove(tool, measured, polys, gutterGroup); // CSS2D labels leave the DOM on removal
      disposeObject(scene);
      disposeObject(tool);
      disposeObject(measured);
      disposeObject(polys);
      disposeObject(gutterGroup);
      renderer.dispose();
      renderer.domElement.remove();
      labels.domElement.remove();
      builtRef.current = null;
      kitRef.current = null;
      setReady(false);
    };
  }, [measurement, layout, bare, appearance]);

  // Selection colour; planner: product colour and highlighted surfaces.
  const highlightKey = (highlightFacetIds ?? []).join('|');
  useEffect(() => {
    const built = builtRef.current;
    if (!built) return;
    const accent = tokenHex('accent', 0xee7623);
    const highlighted = new Set(highlightKey ? highlightKey.split('|') : []);
    const mark = new THREE.Color(HIGHLIGHT);
    for (const [id, mesh] of built.facetMeshes) {
      const color = (mesh.material as THREE.MeshStandardMaterial).color;
      if (id === selectedFacetId) {
        color.setHex(accent);
        continue;
      }
      const tint = facetTints?.[id];
      if (tint !== undefined) color.setHex(tint);
      else if (roofColor && !mesh.userData.flat) color.set(roofColor);
      else color.setHex(mesh.userData.baseColor as number);
      if (highlighted.has(id)) color.lerp(mark, 0.6);
    }
  }, [selectedFacetId, ready, facetTints, highlightKey, roofColor]);

  // Planner: panel colour of the chosen product.
  useEffect(() => {
    builtRef.current?.panelMat.color.set(panelColor ?? COLORS.panel);
  }, [panelColor, ready]);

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

  // Planner: marked areas (points, outline, fill once there are three points, label).
  useEffect(() => {
    const kit = kitRef.current;
    if (!kit) return;
    const old = [...kit.polygons.children];
    kit.polygons.remove(...old);
    old.forEach(disposeObject);
    for (const poly of polygons ?? []) {
      const color = poly.saved ? kit.color : HIGHLIGHT;
      const pts = poly.points.map((p) => new THREE.Vector3(...p));
      const mat = overlayMaterial(color);
      for (const v of pts) {
        const m = marker(kit.radius, mat);
        m.position.copy(v);
        kit.polygons.add(m);
      }
      const ring = poly.closed && pts.length > 2 ? [...pts, pts[0]!] : pts;
      for (let i = 1; i < ring.length; i++) kit.polygons.add(segment(ring[i - 1]!, ring[i]!, color));
      if (pts.length >= 3) {
        // triangulate in the shape's own plane (Newell normal)
        const n = new THREE.Vector3();
        pts.forEach((a, i) => {
          const b = pts[(i + 1) % pts.length]!;
          n.x += (a.y - b.y) * (a.z + b.z);
          n.y += (a.z - b.z) * (a.x + b.x);
          n.z += (a.x - b.x) * (a.y + b.y);
        });
        n.normalize();
        const ref = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
        const u = ref.clone().cross(n).normalize();
        const w = n.clone().cross(u);
        try {
          const tris = THREE.ShapeUtils.triangulateShape(
            pts.map((v) => new THREE.Vector2(v.dot(u), v.dot(w))),
            [],
          );
          const g = new THREE.BufferGeometry().setFromPoints(pts);
          g.setIndex(tris.flat());
          const fill = new THREE.Mesh(
            g,
            new THREE.MeshBasicMaterial({
              color,
              transparent: true,
              opacity: 0.4,
              side: THREE.DoubleSide,
              depthTest: false,
            }),
          );
          fill.renderOrder = OVERLAY_ORDER - 1;
          kit.polygons.add(fill);
        } catch {
          // self-crossing outline: no fill
        }
      }
      if (poly.label) {
        const c = pts
          .reduce((a, v) => a.add(v), new THREE.Vector3())
          .multiplyScalar(1 / Math.max(1, pts.length));
        const tag = label(poly.label, poly.saved ? LABEL : LIVE_LABEL);
        tag.position.copy(c);
        kit.polygons.add(tag);
      }
    }
  }, [polygons, ready]);

  // Planner: gutters along the chosen eaves, downpipes to the ground; eaves that can be picked shown thin.
  useEffect(() => {
    const kit = kitRef.current;
    const built = builtRef.current;
    if (!kit || !built) return;
    const old = [...kit.gutters.children];
    kit.gutters.remove(...old);
    old.forEach(disposeObject);
    if (!gutters) return;
    const tube = (a: THREE.Vector3, b: THREE.Vector3, r: number, color: string, opacity = 1) => {
      const len = a.distanceTo(b);
      if (len < 1e-3) return;
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, len, gutters.boxy ? 4 : 14),
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.45,
          metalness: 0.3,
          transparent: opacity < 1,
          opacity,
        }),
      );
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      m.castShadow = true;
      kit.gutters.add(m);
    };
    const outward = (v: THREE.Vector3) => {
      const d = new THREE.Vector3(v.x - kit.center.x, 0, v.z - kit.center.z);
      return d.lengthSq() ? d.normalize() : new THREE.Vector3(1, 0, 0);
    };
    const chosen = new Set(gutters.edgeIds);
    for (const id of new Set([...gutters.edgeIds, ...(gutters.showPickable ? gutters.pickable : [])])) {
      const ends = built.edgeWorld.get(id);
      if (!ends) continue;
      const off = outward(ends[0].clone().add(ends[1]).multiplyScalar(0.5))
        .multiplyScalar(0.11)
        .add(new THREE.Vector3(0, -0.12, 0));
      const a = ends[0].clone().add(off);
      const b = ends[1].clone().add(off);
      if (chosen.has(id)) tube(a, b, gutters.radius, gutters.color);
      else tube(a, b, 0.04, HIGHLIGHT_CSS, 0.9);
    }
    for (const [lon, lat, h] of gutters.downpipes) {
      const top = built.toWorldLL([lon, lat], h);
      const off = outward(top).multiplyScalar(0.2);
      tube(
        top
          .clone()
          .add(off)
          .add(new THREE.Vector3(0, -0.14, 0)),
        new THREE.Vector3(top.x, 0.05, top.z).add(off),
        gutters.radius * 0.6,
        gutters.color,
      );
    }
  }, [gutters, ready]);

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

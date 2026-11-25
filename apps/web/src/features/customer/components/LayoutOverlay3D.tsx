'use client';

// Customer 3D (first slice): the LOD2 building from Facet.vertexHeightsM, with the contract PanelLayout
// drawn as a separate overlay. Panel positions come from roofView.panels — we do not run a layout engine.
// Camera / lights / orbit follow docs/prototypes/pilliroo-3d. Browser only: next/dynamic({ ssr: false }).
import type { PlacedPanel, PublicRoofView } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { FacadeAppearance, FacadeOpening, FacadeShelter } from '../facade';
import { fractionAlong, placeOnSpan } from '../facade-span';
import {
  buildRoofShell,
  ontoWallLine,
  ROOF_THICKNESS_M,
  type ShellFacetIn,
  type ShellGable,
} from '../roof-shell';
import { coverPosts, isCoverFacet } from '@/components/roof/cover-posts';
import { overhangsByEdge } from '@/components/roof/overhangs';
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
  appearance?: FacadeAppearance | null;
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
  /** Horizontal direction from the house toward the wall that has the porch or the most openings. */
  look: THREE.Vector3;
}

function toWorld([x, y]: XY, h: number) {
  return new THREE.Vector3(x, h, -y);
}

function hexColor(value: string | undefined, fallback: number): number {
  const match = /^#([0-9a-f]{6})$/i.exec(value ?? '');
  return match ? Number.parseInt(match[1]!, 16) : fallback;
}

/** Windows and doors on a vertical wall. The frame sits just outside the wall; the glass is set back into it. */
function addOpenings(
  group: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  ha: number,
  hb: number,
  openings: readonly FacadeOpening[],
  center: THREE.Vector3,
  materials: { glass: THREE.Material; door: THREE.Material; frame: THREE.Material; sill: THREE.Material },
  opacity = 1,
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
    if (opening.gable) continue;
    const w = Math.min(opening.width, 0.95) * len;
    const h = Math.min(opening.height, 0.95) * avgH;
    const sill = opening.sill * avgH; // a door at the top of steps keeps its sill
    const pos = a.clone().lerp(b, opening.centerAlong);
    pos.y = sill + h / 2;
    pos.addScaledVector(out, 0.03);
    const frameMat = opacity < 1 ? faded(materials.frame, opacity) : materials.frame;
    const leafMat =
      opacity < 1
        ? faded(opening.kind === 'door' ? materials.door : materials.glass, opacity)
        : opening.kind === 'door'
          ? materials.door
          : materials.glass;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, h + 0.08, 0.04), frameMat);
    const leaf = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(0.05, w - 0.06), Math.max(0.05, h - 0.06), 0.02),
      leafMat,
    );
    frame.rotation.y = yaw;
    leaf.rotation.y = yaw;
    frame.position.copy(pos);
    leaf.position.copy(pos).addScaledVector(out, -0.015);
    group.add(frame);
    group.add(leaf);
    if (opening.kind === 'window') {
      const ledge = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.12, 0.04, 0.1),
        opacity < 1 ? faded(materials.sill, opacity) : materials.sill,
      );
      ledge.rotation.y = yaw;
      ledge.position.copy(pos);
      ledge.position.y = sill;
      ledge.position.addScaledVector(out, 0.04);
      group.add(ledge);
    }
  }
}

/** Posts and a rail where the photo shows a porch instead of a solid wall. */
function addPorch(
  group: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  ha: number,
  hb: number,
  material: THREE.Material,
) {
  const horiz = new THREE.Vector3(b.x - a.x, 0, b.z - a.z);
  const len = horiz.length();
  if (len < 0.4) return;
  horiz.multiplyScalar(1 / len);
  const yaw = Math.atan2(-horiz.z, horiz.x);
  const count = Math.max(2, Math.round(len / 2.2));
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const h = Math.max(0.4, ha + (hb - ha) * t);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.14), material);
    post.position.copy(a).lerp(b, t);
    post.position.y = h / 2;
    post.castShadow = true;
    group.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, 0.16), material);
  beam.rotation.y = yaw;
  beam.position.copy(a).lerp(b, 0.5);
  beam.position.y = (ha + hb) / 2 - 0.06;
  group.add(beam);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.2, len - 0.2), 0.08, 0.08), material);
  rail.rotation.y = yaw;
  rail.position.copy(a).lerp(b, 0.5);
  rail.position.y = 0.9;
  group.add(rail);
}

function faded(material: THREE.Material, opacity: number): THREE.Material {
  const next = material.clone();
  next.transparent = true;
  next.opacity = opacity;
  return next;
}

function addShelterSlab(
  group: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  shelter: FacadeShelter,
  center: THREE.Vector3,
  material: THREE.Material,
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
  inner0.y = y;
  inner1.y = y;
  const outer0 = inner0.clone().addScaledVector(out, shelter.depthM);
  const outer1 = inner1.clone().addScaledVector(out, shelter.depthM);
  const drop = (p: THREE.Vector3) => p.clone().setY(Math.max(0.05, y - 0.08));
  const slab = addRoofSlab(
    [outer0, outer1, inner1, inner0],
    [drop(outer0), drop(outer1), drop(inner1), drop(inner0)],
    material,
  );
  if (slab) group.add(slab);
  const span = Math.max(0.2, outer0.distanceTo(outer1));
  const count = Math.max(1, Math.round(span / 2.2));
  for (let i = 0; i <= count; i++) {
    const foot = outer0.clone().lerp(outer1, i / count);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, y, 0.14), material);
    post.position.set(foot.x, y / 2, foot.z);
    post.castShadow = true;
    group.add(post);
  }
  const rail = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(0.2, outer0.distanceTo(outer1) - 0.2), 0.08, 0.08),
    material,
  );
  rail.position.copy(outer0).lerp(outer1, 0.5);
  rail.position.y = 0.9;
  rail.rotation.y = Math.atan2(-(outer1.z - outer0.z), outer1.x - outer0.x);
  group.add(rail);
}

/** CC-13: a wall with its own colour gets its own material; otherwise the shared one. */
function wallMaterialOf(base: THREE.Material, color: string | undefined): THREE.Material {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color) || !(base instanceof THREE.MeshStandardMaterial)) return base;
  const mat = base.clone();
  mat.color.set(color);
  return mat;
}

function addGable(
  group: THREE.Group,
  gable: ShellGable,
  wallMat: THREE.Material,
  center: THREE.Vector3,
  byEdge: Map<string, FacadeAppearance['walls'][number]>,
  materials: { glass: THREE.Material; door: THREE.Material; frame: THREE.Material; sill: THREE.Material },
  openEnds: readonly { outer: THREE.Vector3; depth: number }[] = [],
) {
  const rawA = gable.feet[0];
  const rawB = gable.feet[1];
  const worldA = toWorld([rawA.x, rawA.y], 0);
  const worldB = toWorld([rawB.x, rawB.y], 0);
  const span = Math.hypot(worldB.x - worldA.x, worldB.z - worldA.z);
  let footA = rawA;
  let footB = rawB;
  if (span > 0.4) {
    for (const end of openEnds) {
      const cut = Math.min(end.depth, span * 0.46);
      if (cut < 0.3) continue;
      const da = Math.hypot(worldA.x - end.outer.x, worldA.z - end.outer.z);
      const db = Math.hypot(worldB.x - end.outer.x, worldB.z - end.outer.z);
      const t = cut / span;
      if (da < 0.8 && da <= db) {
        footA = {
          ...rawA,
          x: rawA.x + (rawB.x - rawA.x) * t,
          y: rawA.y + (rawB.y - rawA.y) * t,
          z: rawA.z + (rawB.z - rawA.z) * t,
        };
        const inner = worldA.clone().lerp(worldB, t);
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(Math.max(0.2, worldA.distanceTo(inner) - 0.12), 0.08, 0.08),
          materials.frame,
        );
        rail.position.copy(worldA).lerp(inner, 0.5);
        rail.position.y = 0.9;
        rail.rotation.y = Math.atan2(-(inner.z - worldA.z), inner.x - worldA.x);
        group.add(rail);
      } else if (db < 0.8) {
        footB = {
          ...rawB,
          x: rawB.x + (rawA.x - rawB.x) * t,
          y: rawB.y + (rawA.y - rawB.y) * t,
          z: rawB.z + (rawA.z - rawB.z) * t,
        };
        const inner = worldB.clone().lerp(worldA, t);
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(Math.max(0.2, worldB.distanceTo(inner) - 0.12), 0.08, 0.08),
          materials.frame,
        );
        rail.position.copy(worldB).lerp(inner, 0.5);
        rail.position.y = 0.9;
        rail.rotation.y = Math.atan2(-(inner.z - worldB.z), inner.x - worldB.x);
        group.add(rail);
      }
    }
  }
  const apex = gable.apex;
  const spec = byEdge.get([rawA.key, rawB.key].sort().join('|'));
  const material = wallMaterialOf(wallMat, spec?.color);
  const triangle = new THREE.BufferGeometry().setFromPoints([
    toWorld([footA.x, footA.y], footA.z),
    toWorld([footB.x, footB.y], footB.z),
    toWorld([apex.x, apex.y], apex.z),
  ]);
  triangle.computeVertexNormals();
  const face = new THREE.Mesh(triangle, material);
  face.castShadow = face.receiveShadow = true;
  group.add(face);
  const a = worldA;
  const b = worldB;
  const quadA = toWorld([footA.x, footA.y], 0);
  const quadB = toWorld([footB.x, footB.y], 0);
  const quad = new THREE.BufferGeometry().setFromPoints([
    quadA,
    quadB,
    toWorld([footB.x, footB.y], footB.z),
    quadA,
    toWorld([footB.x, footB.y], footB.z),
    toWorld([footA.x, footA.y], footA.z),
  ]);
  quad.computeVertexNormals();
  const wall = new THREE.Mesh(quad, material);
  wall.castShadow = wall.receiveShadow = true;
  group.add(wall);
  // facade fractions are of the outline edge: its ends moved onto the wall, its heights
  const [lineA, lineB] = gable.outlineFeet;
  const openAt = (p: { x: number; y: number }) => {
    const q = ontoWallLine(p, rawA, rawB);
    return toWorld([q.x, q.y], 0);
  };
  addOpenings(
    group,
    openAt(lineA),
    openAt(lineB),
    lineA.z,
    lineB.z,
    spec?.openings ?? [],
    center,
    materials,
    1,
  );
  const gableOut = new THREE.Vector3(-(b.z - a.z), 0, b.x - a.x);
  if (gableOut.dot(a.clone().lerp(b, 0.5).sub(center)) < 0) gableOut.negate();
  if (gableOut.lengthSq() > 1e-6) gableOut.normalize();
  for (const opening of spec?.openings ?? []) {
    if (!opening.gable) continue;
    const base = a.clone().lerp(b, opening.centerAlong);
    const peak = toWorld([apex.x, apex.y], apex.z);
    const pos = base.clone().lerp(peak, 0.62).addScaledVector(gableOut, 0.08);
    const w = Math.min(opening.width, 0.5) * a.distanceTo(b);
    const h = Math.max(0.35, w * 0.75);
    const horiz = new THREE.Vector3(b.x - a.x, 0, b.z - a.z);
    const yaw = Math.atan2(-horiz.z, horiz.length() ? horiz.x : 1);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), materials.glass);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, h + 0.08, 0.04), materials.frame);
    leaf.rotation.y = yaw;
    frame.rotation.y = yaw;
    leaf.position.copy(pos);
    frame.position.copy(pos);
    group.add(frame);
    group.add(leaf);
  }
}

function addRoofSlab(
  top: THREE.Vector3[],
  bottom: THREE.Vector3[],
  material: THREE.Material,
): THREE.Mesh | null {
  if (top.length < 3 || bottom.length !== top.length) return null;
  const tris = THREE.ShapeUtils.triangulateShape(
    top.map((p) => new THREE.Vector2(p.x, -p.z)),
    [],
  );
  const verts = [...bottom, ...top];
  const idx: number[] = [];
  const n = top.length;
  for (const [i, j, k] of tris) idx.push(n + i!, n + j!, n + k!);
  for (const [i, j, k] of tris) idx.push(k!, j!, i!);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    idx.push(i, j, n + j, i, n + j, n + i);
  }
  const geom = new THREE.BufferGeometry().setFromPoints(verts);
  geom.setIndex(idx);
  geom.computeVertexNormals();
  const mesh = new THREE.Mesh(geom, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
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

function buildScene(view: PublicRoofView, scene: THREE.Scene, appearance?: FacadeAppearance | null): Built {
  const shape: RoofShape = {
    facets: view.facets,
    edges: view.edges,
    building: { footprint: view.footprint },
  };
  const project = measurementProjection(shape);
  const paintRoof = Boolean(appearance?.roofColor);
  const paintWalls = Boolean(appearance?.wallColor);
  const roofHex = paintRoof ? hexColor(appearance?.roofColor, COLORS.roof) : COLORS.roof;
  const wallHex = paintWalls ? hexColor(appearance?.wallColor, COLORS.wall) : COLORS.wall;
  const byEdge = new Map<string, FacadeAppearance['walls'][number]>();
  for (const wall of appearance?.walls ?? []) {
    byEdge.set([vertexKey(wall.start), vertexKey(wall.end)].sort().join('|'), wall);
  }
  const footprint = outerRing(view.footprint);
  let cx = 0;
  let cy = 0;
  const fpCount = Math.max(1, footprint.length - 1);
  for (const coord of footprint.slice(0, -1)) {
    const [x, y] = project(coord);
    cx += x;
    cy += y;
  }
  const center = new THREE.Vector3(cx / fpCount, 0, -cy / fpCount);
  const facetMeshes = new Map<string, THREE.Mesh>();
  const segmentUse = new Map<string, number>();
  const spans = new Map<string, { a: XY; b: XY; ha: number; hb: number }[]>();
  const segKey = (a: readonly number[], b: readonly number[]) =>
    [vertexKey(a), vertexKey(b)].sort().join('|');
  const edgeType = new Map<string, string>();
  for (const edge of view.edges) {
    const [a, b] = edge.line.coordinates;
    if (a && b) edgeType.set(segKey(a, b), edge.type);
  }
  const facetPlanes = new Map<string, { normal: THREE.Vector3; point: THREE.Vector3 }>();
  const shellFacets: ShellFacetIn[] = [];
  const planByKey = new Map<string, XY>();

  for (const f of view.facets) {
    const ring = outerRing(f.polygon);
    const heights = f.vertexHeightsM ?? [];
    const n = ring.length - 1;
    const pts2 = ring.slice(0, n).map(project);
    const pts3 = pts2.map((p, i) => toWorld(p, heights[i] ?? 0));
    for (let i = 0; i < n; i++) {
      const k = segKey(ring[i]!, ring[i + 1]!);
      segmentUse.set(k, (segmentUse.get(k) ?? 0) + 1);
      const list = spans.get(k) ?? [];
      list.push({
        a: pts2[i]!,
        b: pts2[(i + 1) % n]!,
        ha: heights[i] ?? 0,
        hb: heights[(i + 1) % n] ?? 0,
      });
      spans.set(k, list);
    }
    shellFacets.push({
      id: f.id,
      ring: ring.slice(0, n).map((p, i) => {
        const [x, y] = pts2[i]!;
        const key = vertexKey(p);
        planByKey.set(key, [x, y]);
        return { key, x, y, z: heights[i] ?? 0 };
      }),
    });
    facetPlanes.set(f.id, facetPlane(pts3));
  }

  const shell = buildRoofShell(
    shellFacets,
    view.edges.flatMap((edge) => {
      const [a, b] = edge.line.coordinates;
      if (!a || !b) return [];
      return [{ type: edge.type, a: vertexKey(a), b: vertexKey(b) }];
    }),
    0,
    // CC-16: every eave and rake has its overhang (photos, register or typical, §3.7)
    overhangsByEdge(view.edges, view.facets, appearance),
  );
  const shellById = new Map(shell.facets.map((facet) => [facet.id, facet]));
  const gableBase = new Set(
    shell.gables.map((gable) => [gable.feet[0].key, gable.feet[1].key].sort().join('|')),
  );

  for (const f of view.facets) {
    const built = shellById.get(f.id);
    if (!built) continue;
    const top = built.top.map((p) => toWorld([p.x, p.y], p.z));
    const bottom = built.bottom.map((p) => toWorld([p.x, p.y], p.z));
    const color = paintRoof ? roofHex : f.orientation === 'FLAT' ? COLORS.flat : COLORS.roof;
    const mesh = addRoofSlab(
      top,
      bottom,
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.85,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    );
    if (!mesh) continue;
    mesh.userData.facetId = f.id;
    mesh.userData.baseColor = color;
    scene.add(mesh);
    facetMeshes.set(f.id, mesh);
  }

  const walls = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    color: wallHex,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  const dressing = {
    glass: new THREE.MeshStandardMaterial({
      color: 0x1a2428,
      emissive: 0x0c181c,
      emissiveIntensity: 0.2,
      roughness: 0.12,
    }),
    door: new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.7 }),
    frame: new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.55 }),
    sill: new THREE.MeshStandardMaterial({ color: 0xd5d0c6, roughness: 0.6 }),
  };
  const shelterMat = new THREE.MeshStandardMaterial({
    color: roofHex,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const openEnds: { outer: THREE.Vector3; depth: number }[] = [];
  const sheltersByEdge = new Map<string, FacadeShelter[]>();
  for (const shelter of appearance?.shelters ?? []) {
    const list = sheltersByEdge.get(shelter.edgeKey) ?? [];
    list.push(shelter);
    sheltersByEdge.set(shelter.edgeKey, list);
  }
  const addVerticalWall = (
    a: XY,
    b: XY,
    ha: number,
    hb: number,
    openings: readonly FacadeOpening[],
    opacity: number,
    shelters: readonly FacadeShelter[],
    open: boolean,
    outerA: XY,
    outerB: XY,
    color?: string,
    outerHa = ha,
    outerHb = hb,
  ) => {
    const material = wallMaterialOf(wallMat, color);
    const porch = shelters.find((shelter) => shelter.width >= 0.7);
    const eaveA = toWorld(outerA, 0);
    const eaveB = toWorld(outerB, 0);
    let wallA = toWorld(a, 0);
    let wallB = toWorld(b, 0);
    if (porch) {
      const horiz = new THREE.Vector3(eaveB.x - eaveA.x, 0, eaveB.z - eaveA.z);
      if (horiz.length() > 0.2) {
        horiz.multiplyScalar(1 / horiz.length());
        const out = new THREE.Vector3(-horiz.z, 0, horiz.x);
        if (out.dot(eaveA.clone().lerp(eaveB, 0.5).sub(center)) < 0) out.negate();
        wallA = eaveA.clone().addScaledVector(out, -porch.depthM);
        wallB = eaveB.clone().addScaledVector(out, -porch.depthM);
        const start = Math.max(0, porch.centerAlong - porch.width / 2);
        const end = Math.min(1, porch.centerAlong + porch.width / 2);
        const outer0 = start < 0.08 ? eaveA.clone() : eaveA.clone().lerp(eaveB, start);
        const outer1 = end > 0.92 ? eaveB.clone() : eaveA.clone().lerp(eaveB, end);
        openEnds.push({ outer: outer0, depth: porch.depthM }, { outer: outer1, depth: porch.depthM });
        const count = Math.max(1, Math.round(outer0.distanceTo(outer1) / 2.2));
        for (let i = 0; i <= count; i++) {
          const t = i / count;
          const foot = outer0.clone().lerp(outer1, t);
          const h = Math.max(0.4, ha + (hb - ha) * (start + (end - start) * t));
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.14), wallMat);
          post.position.set(foot.x, h / 2, foot.z);
          post.castShadow = true;
          walls.add(post);
        }
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(Math.max(0.2, outer0.distanceTo(outer1) - 0.2), 0.08, 0.08),
          dressing.frame,
        );
        rail.position.copy(outer0).lerp(outer1, 0.5);
        rail.position.y = 0.9;
        rail.rotation.y = Math.atan2(-(outer1.z - outer0.z), outer1.x - outer0.x);
        walls.add(rail);
      }
    }
    const g = new THREE.BufferGeometry().setFromPoints([
      wallA,
      wallB,
      wallB.clone().setY(hb),
      wallA,
      wallB.clone().setY(hb),
      wallA.clone().setY(ha),
    ]);
    g.computeVertexNormals();
    if (open && !porch) {
      addPorch(walls, wallA, wallB, ha, hb, dressing.frame);
    } else {
      const wall = new THREE.Mesh(g, material);
      wall.castShadow = wall.receiveShadow = true;
      walls.add(wall);
    }
    if (porch) {
      addOpenings(walls, wallA, wallB, ha, hb, openings, center, dressing, opacity);
    } else {
      // facade fractions are of the outline edge: its ends moved onto the wall, its heights
      const line = (p: XY) => {
        const q = ontoWallLine({ x: p[0], y: p[1] }, { x: a[0], y: a[1] }, { x: b[0], y: b[1] });
        return toWorld([q.x, q.y], 0);
      };
      addOpenings(walls, line(outerA), line(outerB), outerHa, outerHb, openings, center, dressing, opacity);
    }
    for (const shelter of shelters) {
      if (shelter === porch) continue;
      addShelterSlab(walls, wallA, wallB, shelter, center, shelterMat);
    }
  };
  // Covers (carport, boat shelter) stand on posts along their free edges, no walls under them
  const houseSegments: [XY, XY][] = [];
  for (const f of view.facets) {
    if (isCoverFacet(f.id)) continue;
    const ring = outerRing(f.polygon);
    for (let i = 0; i < ring.length - 1; i++) {
      if ((segmentUse.get(segKey(ring[i]!, ring[i + 1]!)) ?? 0) === 1)
        houseSegments.push([project(ring[i]!), project(ring[i + 1]!)]);
    }
  }
  for (const f of view.facets) {
    if (!isCoverFacet(f.id)) continue;
    const plane = facetPlanes.get(f.id);
    const ring = outerRing(f.polygon).slice(0, -1).map(project);
    for (const [x, y] of coverPosts(ring, houseSegments)) {
      const top = plane
        ? Math.abs(plane.normal.y) < 1e-6
          ? plane.point.y
          : plane.point.y -
            (plane.normal.x * (x - plane.point.x) + plane.normal.z * (-y - plane.point.z)) / plane.normal.y
        : 2.4;
      const h = Math.max(0.5, top - ROOF_THICKNESS_M - 0.05);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.14), wallMat);
      post.position.set(x, h / 2, -y);
      post.castShadow = true;
      walls.add(post);
    }
  }
  for (const f of view.facets) {
    if (isCoverFacet(f.id)) continue;
    const ring = outerRing(f.polygon);
    const heights = f.vertexHeightsM ?? [];
    for (let i = 0; i < ring.length - 1; i++) {
      const key = segKey(ring[i]!, ring[i + 1]!);
      if ((segmentUse.get(key) ?? 0) > 1 || gableBase.has(key)) continue;
      const type = edgeType.get(key);
      if (type === 'ridge' || type === 'hip' || type === 'valley' || type === 'rake') continue;
      const spec = byEdge.get(key);
      const sameDir = spec ? vertexKey(ring[i]!) === vertexKey(spec.start) : true;
      const ka = vertexKey(sameDir ? ring[i]! : ring[i + 1]!);
      const kb = vertexKey(sameDir ? ring[i + 1]! : ring[i]!);
      const pa = project(sameDir ? ring[i]! : ring[i + 1]!);
      const pb = project(sameDir ? ring[i + 1]! : ring[i]!);
      const ha = sameDir ? (heights[i] ?? 0) : (heights[i + 1] ?? 0);
      const hb = sameDir ? (heights[i + 1] ?? 0) : (heights[i] ?? 0);
      const wa = shell.walls.get(ka);
      const wb = shell.walls.get(kb);
      addVerticalWall(
        wa ? [wa.x, wa.y] : pa,
        wb ? [wb.x, wb.y] : pb,
        wa?.z ?? ha,
        wb?.z ?? hb,
        spec?.openings ?? [],
        1,
        sheltersByEdge.get(key) ?? [],
        spec?.open === true,
        pa,
        pb,
        spec?.color,
        ha,
        hb,
      );
    }
  }
  // Shared plan edge with a height gap: the wall runs between the two roofs, not down to the ground.
  for (const [key, list] of spans) {
    if (list.length < 2 || gableBase.has(key)) continue;
    const first = list[0]!;
    const other = list[1]!;
    const same =
      Math.hypot(other.a[0] - first.a[0], other.a[1] - first.a[1]) <=
      Math.hypot(other.a[0] - first.b[0], other.a[1] - first.b[1]);
    const oha = same ? other.ha : other.hb;
    const ohb = same ? other.hb : other.ha;
    if (Math.abs(first.ha - oha) <= 0.3 && Math.abs(first.hb - ohb) <= 0.3) continue;
    const g = new THREE.BufferGeometry().setFromPoints([
      toWorld(first.a, Math.min(first.ha, oha)),
      toWorld(first.b, Math.min(first.hb, ohb)),
      toWorld(first.b, Math.max(first.hb, ohb)),
      toWorld(first.a, Math.min(first.ha, oha)),
      toWorld(first.b, Math.max(first.hb, ohb)),
      toWorld(first.a, Math.max(first.ha, oha)),
    ]);
    g.computeVertexNormals();
    const step = new THREE.Mesh(g, wallMat);
    step.castShadow = step.receiveShadow = true;
    walls.add(step);
  }
  const pieceOfGable = (gable: ShellGable, start: readonly number[], end: readonly number[]) => {
    const a = planByKey.get(gable.feet[0].key);
    const b = planByKey.get(gable.feet[1].key);
    if (!a || !b) return null;
    const [sx, sy] = project(start);
    const [ex, ey] = project(end);
    const ta = fractionAlong({ x: a[0], y: a[1] }, { x: b[0], y: b[1] }, { x: sx, y: sy });
    const tb = fractionAlong({ x: a[0], y: a[1] }, { x: b[0], y: b[1] }, { x: ex, y: ey });
    if (ta === null || tb === null) return null;
    const span = Math.abs(tb - ta);
    if (span < 0.12 || span > 0.92) return null;
    return { ta, tb };
  };
  for (const gable of shell.gables) {
    const key = [gable.feet[0].key, gable.feet[1].key].sort().join('|');
    if (!byEdge.has(key) && appearance) {
      const openings: FacadeOpening[] = [];
      for (const wall of appearance.walls) {
        const hit = pieceOfGable(gable, wall.start, wall.end);
        if (!hit) continue;
        for (const opening of wall.openings) {
          openings.push({
            ...opening,
            centerAlong: placeOnSpan(hit.ta, hit.tb, opening.centerAlong, opening.width).centerAlong,
          });
        }
      }
      const sample = appearance.walls[0];
      if (sample && openings.length > 0) byEdge.set(key, { ...sample, id: key, openings });
    }
    addGable(walls, gable, wallMat, center, byEdge, dressing, openEnds);
    const own = sheltersByEdge.get(key) ?? [];
    const shelters =
      own.length > 0 || !appearance
        ? own
        : (appearance.shelters?.flatMap((shelter) => {
            const wall = appearance.walls.find(
              (item) => [vertexKey(item.start), vertexKey(item.end)].sort().join('|') === shelter.edgeKey,
            );
            if (!wall) return [];
            const hit = pieceOfGable(gable, wall.start, wall.end);
            if (!hit) return [];
            const placed = placeOnSpan(hit.ta, hit.tb, shelter.centerAlong, shelter.width);
            return [{ ...shelter, edgeKey: key, centerAlong: placed.centerAlong, width: placed.width }];
          }) ?? []);
    const a = toWorld([gable.feet[0].x, gable.feet[0].y], 0);
    const b = toWorld([gable.feet[1].x, gable.feet[1].y], 0);
    for (const shelter of shelters) addShelterSlab(walls, a, b, shelter, center, shelterMat);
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

  const shelterWallId = appearance?.shelters?.slice().sort((a, b) => b.width - a.width)[0]?.wallId;
  const dressed =
    appearance?.walls.find((wall) => wall.id === shelterWallId) ??
    appearance?.walls.reduce<(typeof appearance.walls)[number] | undefined>(
      (best, wall) => ((wall.openings?.length ?? 0) > (best?.openings?.length ?? 0) ? wall : best),
      undefined,
    );
  const look = new THREE.Vector3(0.75, 0, 1.45);
  if (dressed) {
    const [ax, ay] = project(dressed.start);
    const [bx, by] = project(dressed.end);
    const mid = new THREE.Vector3((ax + bx) / 2, 0, -(ay + by) / 2);
    const out = mid.sub(center);
    out.y = 0;
    if (out.lengthSq() > 0.01) look.copy(out.normalize());
  }

  return { facetMeshes, walls, panels, look };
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
  appearance,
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
    const built = buildScene(view, scene, appearance);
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
    const startOffset = built.look.clone().multiplyScalar(span * 1.35);
    startOffset.y = span * 0.28;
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
  }, [view, appearance]);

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

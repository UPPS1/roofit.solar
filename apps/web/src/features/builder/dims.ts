// Builder's dimensions of a house: each wall's real length (the LOD2 outline less the eave overhangs at
// its ends, CC-16), its heights above its own ground (CC-15) and every window and door in metres.
// The same wall positions as the 3D view: `buildRoofShell` with the same overhangs.
import type { RoofMeasurement } from '@roofit/contracts';
import { isCoverFacet } from '@/components/roof/cover-posts';
import { overhangsByEdge, edgeKeyOf } from '@/components/roof/overhangs';
import { measurementProjection, outerRing, vertexKey, type XY } from '@/components/roof/plan-geometry';
import type { FacadeAppearance } from '@/features/customer/facade';
import {
  buildRoofShell,
  ontoWallLine,
  type ShellFacetIn,
  type ShellVertex,
} from '@/features/customer/roof-shell';

export type Compass = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export type OpeningDims = {
  kind: 'window' | 'door';
  /** In the triangular gable, above the eave. */
  gable: boolean;
  widthM: number;
  heightM: number;
  /** Lower edge above the ground at this wall. */
  sillM: number;
  /** From the wall's corner at `fromSide` to the opening's near edge. */
  fromCornerM: number;
};

export type WallDims = {
  id: string;
  facingDeg: number;
  /** The LOD2 roof edge above the wall (roof outline). */
  outlineM: number;
  /** The wall itself, between its corners. */
  wallM: number;
  /** Eave overhang of the roof edge above this wall. */
  overhangM: number;
  /** Ground at the wall to the underside of the roof: lowest and highest point (a gable rises). */
  eaveHeightM: number;
  topHeightM: number;
  /** Which corner the openings are measured from. */
  fromSide: Compass;
  openings: OpeningDims[];
};

const COMPASS: Compass[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const compassOf = (east: number, north: number): Compass => {
  const deg = ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
  return COMPASS[Math.round(deg / 45) % 8]!;
};
/** Centimetres; `+ 0` turns -0 into 0 so nothing shows as "−0,00 m". */
const r2 = (n: number) => Math.round(n * 100) / 100 + 0;

/** Every facade wall with its dimensions; without a facade, one wall per eave and rake of the outline. */
export function builderDims(m: RoofMeasurement, facade?: FacadeAppearance | null): WallDims[] {
  const project = measurementProjection(m);
  const shellFacets: ShellFacetIn[] = m.facets.map((f) => {
    const ring = outerRing(f.polygon);
    const heights = f.vertexHeightsM ?? [];
    return {
      id: f.id,
      ring: ring.slice(0, -1).map((c, i) => {
        const [x, y] = project(c);
        return { key: vertexKey(c), x, y, z: heights[i] ?? 0 };
      }),
    };
  });
  const overhangs = overhangsByEdge(m.edges, m.facets, facade);
  const shell = buildRoofShell(
    shellFacets,
    m.edges.flatMap((e) => {
      const c = e.line.coordinates;
      const a = c[0];
      const b = c[c.length - 1];
      return a && b ? [{ type: e.type, a: vertexKey(a), b: vertexKey(b) }] : [];
    }),
    0,
    overhangs,
  );
  const outlineAt = new Map<string, ShellVertex>();
  for (const f of shellFacets) for (const v of f.ring) if (!outlineAt.has(v.key)) outlineAt.set(v.key, v);
  const apex = new Map(shell.gables.map((g) => [g.apex.key, g.apex]));
  const wallAt = (key: string) => shell.walls.get(key) ?? apex.get(key) ?? outlineAt.get(key);

  const walls =
    facade?.walls ??
    m.edges
      .filter((e) => (e.type === 'eave' || e.type === 'rake') && !e.facetIds.every(isCoverFacet))
      .map((e, i) => {
        const c = e.line.coordinates;
        const [ax, ay] = project(c[0]!);
        const [bx, by] = project(c[c.length - 1]!);
        const facing = ((Math.atan2(by - ay, -(bx - ax)) * 180) / Math.PI + 360) % 360;
        return {
          id: `${e.type === 'rake' ? 'R' : 'E'}-${i + 1}`,
          start: c[0]!,
          end: c[c.length - 1]!,
          lengthM: Math.hypot(bx - ax, by - ay),
          heightM: 0,
          facingDeg: facing,
          openings: [],
        } as FacadeAppearance['walls'][number];
      });

  return walls.flatMap((w) => {
    const ka = vertexKey(w.start);
    const kb = vertexKey(w.end);
    const oa = outlineAt.get(ka);
    const ob = outlineAt.get(kb);
    if (!oa || !ob) return [];
    const wa = wallAt(ka)!;
    const wb = wallAt(kb)!;
    const ground = Math.max(0, w.groundM ?? 0);
    const outlineM = Math.hypot(ob.x - oa.x, ob.y - oa.y);
    const wallM = Math.hypot(wb.x - wa.x, wb.y - wa.y);
    // where the real start corner is along the outline edge
    const onOutline = ontoWallLine(wa, oa, ob);
    const startInM = Math.hypot(onOutline.x - oa.x, onOutline.y - oa.y);
    const heightM = w.heightM > 0 ? w.heightM : Math.min(oa.z, ob.z);
    const mid: XY = [(oa.x + ob.x) / 2, (oa.y + ob.y) / 2];
    return [
      {
        id: w.id,
        facingDeg: w.facingDeg,
        outlineM: r2(outlineM),
        wallM: r2(wallM),
        overhangM: r2(overhangs[edgeKeyOf(w.start, w.end)] ?? 0),
        eaveHeightM: r2(Math.min(wa.z, wb.z) - ground),
        topHeightM: r2(Math.max(wa.z, wb.z) - ground),
        fromSide: compassOf(oa.x - mid[0], oa.y - mid[1]),
        openings: w.openings.map((o) => ({
          kind: o.kind,
          gable: o.gable === true,
          widthM: r2(o.width * outlineM),
          heightM: r2(o.gable ? o.width * outlineM : o.height * heightM),
          sillM: r2(o.sill * heightM - ground),
          fromCornerM: r2((o.centerAlong - o.width / 2) * outlineM - startInM),
        })),
      },
    ];
  });
}

/** CSV (semicolon, decimal comma) of the walls, openings and point-to-point measurements. */
export function builderCsv(
  walls: readonly WallDims[],
  measures: readonly { label: string; lengthM: number; horizontalM: number; verticalM: number }[],
  labels: { wall: string; opening: string; measure: string; header: string },
): string {
  const n = (v: number) => v.toFixed(2).replace('.', ',');
  const rows = [labels.header];
  for (const w of walls) {
    rows.push(
      [
        labels.wall,
        w.id,
        w.fromSide,
        n(w.outlineM),
        n(w.wallM),
        n(w.overhangM),
        n(w.eaveHeightM),
        n(w.topHeightM),
        '',
        '',
      ].join(';'),
    );
    for (const o of w.openings) {
      rows.push(
        [
          labels.opening,
          w.id,
          o.kind,
          n(o.widthM),
          n(o.heightM),
          '',
          n(o.sillM),
          '',
          n(o.fromCornerM),
          '',
        ].join(';'),
      );
    }
  }
  for (const m of measures) {
    rows.push(
      [labels.measure, m.label, '', n(m.lengthM), n(m.horizontalM), '', n(m.verticalM), '', '', ''].join(';'),
    );
  }
  return rows.join('\n') + '\n';
}

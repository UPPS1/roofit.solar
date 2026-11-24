// Facade benchmark: how close a reading (from photos, by the AI or by hand) comes to the truth (from
// drawings). Walls are matched by id (both come from the same LOD2 walls); openings on a wall by their
// centre along it. Errors are in metres, so a change to the reader can be judged in numbers.
import type { FacadeAppearance, FacadeOpening, FacadeWall } from './types';

/** Openings further apart than this along the wall (m) are not the same opening. */
const MATCH_M = 1.5;

export type WallScore = {
  id: string;
  truth: number;
  read: number;
  matched: number;
  kindWrong: number;
};

export type FacadeScore = {
  walls: WallScore[];
  truth: number;
  read: number;
  matched: number;
  /** matched / truth and matched / read */
  recall: number;
  precision: number;
  /** Mean absolute error over matched openings, metres. */
  centreM: number;
  widthM: number;
  sillM: number;
  headM: number;
};

type Metric = { centre: number; width: number; sill: number; head: number; kind: FacadeOpening['kind'] };

const metric = (w: FacadeWall, o: FacadeOpening): Metric => ({
  centre: o.centerAlong * w.lengthM,
  width: o.width * w.lengthM,
  sill: o.kind === 'door' && o.sill === 0 ? 0 : o.sill * w.heightM,
  head: (o.sill + o.height) * w.heightM,
  kind: o.kind,
});

const mean = (v: number[]) => (v.length === 0 ? 0 : v.reduce((s, x) => s + x, 0) / v.length);
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function scoreFacade(reading: FacadeAppearance, truth: FacadeAppearance): FacadeScore {
  const readById = new Map(reading.walls.map((w) => [w.id, w]));
  const errors = {
    centre: [] as number[],
    width: [] as number[],
    sill: [] as number[],
    head: [] as number[],
  };
  const walls: WallScore[] = [];
  for (const tw of truth.walls) {
    const rw = readById.get(tw.id);
    const want = tw.openings.filter((o) => !o.gable).map((o) => metric(tw, o));
    const got = rw ? rw.openings.filter((o) => !o.gable).map((o) => metric(rw, o)) : [];
    // greedy: the closest pairs first
    const pairs: { i: number; j: number; d: number }[] = [];
    want.forEach((a, i) =>
      got.forEach((b, j) => {
        const d = Math.abs(a.centre - b.centre) + (a.kind === b.kind ? 0 : 0.5);
        if (Math.abs(a.centre - b.centre) <= MATCH_M) pairs.push({ i, j, d });
      }),
    );
    pairs.sort((p, q) => p.d - q.d);
    const usedI = new Set<number>();
    const usedJ = new Set<number>();
    let kindWrong = 0;
    for (const p of pairs) {
      if (usedI.has(p.i) || usedJ.has(p.j)) continue;
      usedI.add(p.i);
      usedJ.add(p.j);
      const a = want[p.i]!;
      const b = got[p.j]!;
      if (a.kind !== b.kind) kindWrong++;
      errors.centre.push(Math.abs(a.centre - b.centre));
      errors.width.push(Math.abs(a.width - b.width));
      errors.sill.push(Math.abs(a.sill - b.sill));
      errors.head.push(Math.abs(a.head - b.head));
    }
    walls.push({ id: tw.id, truth: want.length, read: got.length, matched: usedI.size, kindWrong });
  }
  const truthN = walls.reduce((s, w) => s + w.truth, 0);
  const readN = walls.reduce((s, w) => s + w.read, 0);
  const matched = walls.reduce((s, w) => s + w.matched, 0);
  return {
    walls,
    truth: truthN,
    read: readN,
    matched,
    recall: truthN === 0 ? 1 : r3(matched / truthN),
    precision: readN === 0 ? 1 : r3(matched / readN),
    centreM: r3(mean(errors.centre)),
    widthM: r3(mean(errors.width)),
    sillM: r3(mean(errors.sill)),
    headM: r3(mean(errors.head)),
  };
}

// Facade priors: a reading from photos is noisy opening by opening, but a house is built on a few
// lines. On every storey the window and door heads sit on one line (a test house's drawings: every
// head at +2.100 on the ground floor, +4.900 in the attic), and the windows of a kind share a sill.
// Heights are compared on the whole house in metres above the model's zero, so photos of different
// walls average each other's error out. Gable diamonds and lone openings are left as read.

import type { FacadeAppearance, FacadeOpening, FacadeWall } from './types';

/** Heads (and sills) closer than this belong to one line (m). */
const LINE_TOLERANCE_M = 0.35;
/** A line needs this many openings before it moves any of them. */
const MIN_ON_LINE = 2;
const MIN_HEIGHT_M = 0.15;

type Ref = { wall: FacadeWall; index: number; value: number };

const median = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** Groups sorted values into lines: a new line starts after a gap larger than the tolerance. */
function lines(refs: Ref[]): Ref[][] {
  const sorted = [...refs].sort((a, b) => a.value - b.value);
  const out: Ref[][] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.value - last[last.length - 1]!.value <= LINE_TOLERANCE_M) last.push(r);
    else out.push([r]);
  }
  return out;
}

/** The line each value moves to (its line's median), or the value itself on a lone line. */
function snapped(refs: Ref[]): Map<Ref, number> {
  const to = new Map<Ref, number>();
  for (const line of lines(refs)) {
    const target = line.length >= MIN_ON_LINE ? median(line.map((r) => r.value)) : null;
    for (const r of line) to.set(r, target ?? r.value);
  }
  return to;
}

/** Aligns opening heads on the whole house, and window sills, to the lines they cluster on. */
export function regularizeFacade(appearance: FacadeAppearance): FacadeAppearance {
  const walls = appearance.walls.map((w) => ({ ...w, openings: w.openings.map((o) => ({ ...o })) }));
  const heads: Ref[] = [];
  const sills: Ref[] = [];
  for (const wall of walls) {
    const h = wall.heightM;
    if (!(h > 0)) continue;
    wall.openings.forEach((o, index) => {
      if (o.gable) return;
      heads.push({ wall, index, value: (o.sill + o.height) * h });
      if (o.kind === 'window') sills.push({ wall, index, value: o.sill * h });
    });
  }
  const headTo = snapped(heads);
  const sillTo = snapped(sills);
  const bottomOf = new Map<string, number>();
  for (const [r, v] of sillTo) bottomOf.set(`${r.wall.id}#${r.index}`, v);
  for (const [r, top] of headTo) {
    const h = r.wall.heightM;
    const o: FacadeOpening = r.wall.openings[r.index]!;
    const bottom = bottomOf.get(`${r.wall.id}#${r.index}`) ?? o.sill * h;
    const height = Math.max(MIN_HEIGHT_M, top - bottom);
    o.sill = round(bottom / h);
    o.height = round(height / h);
  }
  return { ...appearance, walls };
}

const round = (v: number) => Math.round(v * 10_000) / 10_000;

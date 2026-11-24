// `pnpm --filter @roofit/api facade:score <truth.json> <reading.json> [--regularize] [--ground-from <facade.json>]`
// Facade benchmark: compares a facade reading (from photos) with the truth (from drawings) and prints
// recall, precision and the errors in metres, per wall and in total. `--regularize` scores the reading
// after the facade priors (`regularizeFacade`), as the API saves it. `--ground-from` takes each wall's
// `groundM` from another facade (the laser scan's, or the truth's to see what the ground is worth) and
// lifts the reading's openings by it, as `withGround` does.
// Benchmark houses: docs/validation/facade-benchmark.md.
import { readFileSync } from 'node:fs';
import { liftWall } from '../facade/ground';
import { regularizeFacade } from '../facade/regularize';
import { scoreFacade } from '../facade/score';
import type { FacadeAppearance } from '../facade/types';

const args = process.argv.slice(2).filter((a) => a !== '--');
const groundFile = args.includes('--ground-from') ? args[args.indexOf('--ground-from') + 1] : undefined;
const files = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--ground-from');
if (files.length !== 2) {
  console.error('usage: pnpm --filter @roofit/api facade:score <truth.json> <reading.json> [--regularize]');
  process.exit(2);
}
const read = (f: string) => JSON.parse(readFileSync(f, 'utf8')) as FacadeAppearance;
const truth = read(files[0]!);
let reading = read(files[1]!);
if (groundFile) {
  const ground = new Map(read(groundFile).walls.map((w) => [w.id, w.groundM]));
  reading = {
    ...reading,
    walls: reading.walls.map((w) => {
      const g = ground.get(w.id);
      return typeof g === 'number' ? liftWall(w, g) : w;
    }),
  };
}
if (args.includes('--regularize')) reading = regularizeFacade(reading);
const s = scoreFacade(reading, truth);

console.log('wall    truth read matched kind-wrong');
for (const w of s.walls) {
  if (w.truth === 0 && w.read === 0) continue;
  console.log(
    `${w.id.padEnd(7)} ${String(w.truth).padStart(5)} ${String(w.read).padStart(4)} ${String(w.matched).padStart(7)} ${String(w.kindWrong).padStart(10)}`,
  );
}
console.log(
  `\nopenings: truth ${s.truth}, read ${s.read}, matched ${s.matched} — recall ${s.recall}, precision ${s.precision}`,
);
console.log(`mean error (m): centre ${s.centreM}, width ${s.widthM}, sill ${s.sillM}, head ${s.headM}`);

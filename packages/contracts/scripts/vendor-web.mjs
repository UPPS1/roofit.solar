// contracts:vendor — copies the built package into apps/web/vendor/roofit-contracts (CC-10.1).
// The hosted web app installs @roofit/contracts with npm from that folder (`file:vendor/…`), so the
// copy must match the package. Run after `contract:gen` and any change under src/:
//   pnpm contracts:vendor          build + copy
//   pnpm contracts:vendor:check    build + compare, exit 1 when the copy is stale (CI)
// The copy's own package.json is hand-written (it points at lib/) and is left alone.
import { cp, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vendor = resolve(pkg, '../../apps/web/vendor/roofit-contracts');
/** source in the package → path in the copy */
const PARTS = [
  ['dist', 'lib'],
  ['fixtures', 'fixtures'],
  ['openapi.yaml', 'openapi.yaml'],
];
/** Never ship a working mock password (the hosted app bundles the mocks). */
const FORBIDDEN = ['password123'];

/** All files under `root` (or `root` itself when it is a file); none when it is missing. */
async function files(root) {
  const s = await stat(root).catch(() => null);
  if (!s) return [];
  if (!s.isDirectory()) return [root];
  const out = [];
  for (const e of await readdir(root, { withFileTypes: true })) {
    const p = join(root, e.name);
    if (e.isDirectory()) out.push(...(await files(p)));
    else out.push(p);
  }
  return out;
}

/** Text compared without line-ending differences (Windows checkouts). */
async function content(file) {
  const buf = await readFile(file);
  return /\.(js|mjs|ts|json|ya?ml|md)$/.test(file) ? buf.toString('utf8').replace(/\r\n/g, '\n') : buf;
}

async function snapshot(base, rel) {
  const root = join(base, rel);
  const map = new Map();
  for (const f of await files(root)) map.set(relative(base, f).replace(/\\/g, '/'), await content(f));
  return map;
}

const same = (a, b) => (Buffer.isBuffer(a) && Buffer.isBuffer(b) ? a.equals(b) : a === b);

async function check() {
  const problems = [];
  for (const [from, to] of PARTS) {
    const want = await snapshot(pkg, from);
    const have = await snapshot(vendor, to);
    for (const [path, data] of want) {
      const target = to + path.slice(from.length);
      if (!have.has(target)) problems.push(`missing ${target}`);
      else if (!same(have.get(target), data)) problems.push(`differs ${target}`);
    }
    for (const path of have.keys()) {
      const source = from + path.slice(to.length);
      if (!want.has(source)) problems.push(`extra ${path}`);
    }
  }
  return problems;
}

async function forbidden() {
  const hits = [];
  for (const f of await files(join(vendor, 'lib'))) {
    const text = (await content(f)).toString();
    for (const word of FORBIDDEN) if (text.includes(word)) hits.push(`${relative(vendor, f)}: ${word}`);
  }
  return hits;
}

const checkOnly = process.argv.includes('--check');
if (!checkOnly) {
  await mkdir(vendor, { recursive: true });
  for (const [from, to] of PARTS) {
    await rm(join(vendor, to), { recursive: true, force: true });
    await cp(join(pkg, from), join(vendor, to), { recursive: true });
  }
}
const problems = [...(await check()), ...(await forbidden()).map((h) => `forbidden ${h}`)];
if (problems.length) {
  console.error(`contracts:vendor — apps/web/vendor/roofit-contracts is not up to date:`);
  for (const p of problems.slice(0, 30)) console.error(`  ${p}`);
  if (problems.length > 30) console.error(`  … and ${problems.length - 30} more`);
  console.error('Run `pnpm contracts:vendor` and commit the result.');
  process.exit(1);
}
console.log(`contracts:vendor — ${checkOnly ? 'up to date' : 'copied'} (${relative(process.cwd(), vendor)})`);

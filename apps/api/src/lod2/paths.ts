// Resolves `data:import-lod2` arguments: files, folders, globs. cmd.exe does not expand `*.gml`.
import { existsSync, globSync, statSync } from 'node:fs';
import { isAbsolute, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Bundled Land Board extracts of the 15 BE-0.1 test buildings (real CityGML, no download). */
export const LOD2_DEMO_DIR = fileURLToPath(new URL('../../test-data/raw/maaamet-lod2', import.meta.url));

const GML_GLOB = '**/*.{gml,xml,GML,XML}';

export const LOD2_EMPTY_WARNING =
  'BUILDINGS=lod2 but lod2_buildings is empty: GET /v1/buildings will return []. ' +
  'Import Land Board CityGML first (`pnpm --filter @roofit/api data:import-lod2 --demo` or a municipality .gml). ' +
  'GEOCODER=inads + BUILDINGS=fixture cannot pair: real In-ADS coordinates do not match fixture footprints. ' +
  'See apps/api/README.md.';

/** Windows walkthrough used in `--help` and when a zip is passed instead of CityGML. */
export const WINDOWS_IMPORT_HELP = `Windows (PowerShell), repo C:\\Users\\matti\\Documents\\roofit.solar:

  cd C:\\Users\\matti\\Documents\\roofit.solar
  copy .env.example .env
  # .env: GEOCODER=inads, BUILDINGS=lod2, NEXT_PUBLIC_API_MOCK=0

  pnpm db:migrate
  pnpm --filter @roofit/api data:import-lod2 --demo

  # Full municipality (ADR 0001): https://geoportaal.maaruum.ee/eng/spatial-data/geo3d/download-3d-data-p837.html
  # e.g. hooned_lod2-Voru_linn-citygml.zip or hooned_lod2-Tallinn-citygml.zip
  tar -xf $env:USERPROFILE\\Downloads\\hooned_lod2-Voru_linn-citygml.zip
  pnpm --filter @roofit/api data:import-lod2 .\\hooned_lod2-Voru_linn.gml

  # cmd.exe does not expand *.gml — pass the folder, or a glob (this command expands it):
  pnpm --filter @roofit/api data:import-lod2 .\\lod2`;

export const IMPORT_USAGE = `usage: pnpm --filter @roofit/api data:import-lod2 <file.gml|folder|glob> [...]
       pnpm --filter @roofit/api data:import-lod2 --demo

Land Board LOD2 CityGML → lod2_buildings (BE-6.1, ADR 0001). Public data, no key.
Pass .gml/.xml files, a folder of them, or a glob (needed on Windows cmd.exe).
Do not pass the .zip: unzip it first.

--demo  the 15 bundled test buildings (apps/api/test-data/raw/maaamet-lod2)

${WINDOWS_IMPORT_HELP}`;

export function isZipPath(file: string): boolean {
  return /\.zip$/i.test(file);
}

export function zipImportMessage(file: string): string {
  return `${file} is a zip, not CityGML.\nUnzip it, then import the .gml or the folder.\n\n${WINDOWS_IMPORT_HELP}`;
}

const looksLikeGlob = (s: string): boolean => /[*?[\]]/.test(s);

/**
 * Turns CLI arguments into existing GML/XML files.
 * `cwd` is where the user ran the command (`INIT_CWD` with pnpm --filter).
 */
export function expandImportPaths(args: string[], cwd: string): string[] {
  const out: string[] = [];
  for (const raw of args) {
    const arg = raw.trim();
    if (arg.length === 0 || arg === '--') continue;
    if (arg === '--demo') {
      out.push(...expandOne(LOD2_DEMO_DIR, cwd));
      continue;
    }
    if (looksLikeGlob(arg)) {
      out.push(...expandGlob(arg, cwd));
      continue;
    }
    out.push(...expandOne(arg, cwd));
  }
  return [...new Set(out)];
}

function expandOne(arg: string, cwd: string): string[] {
  const resolved = isAbsolute(arg) ? arg : resolve(cwd, arg);
  if (!existsSync(resolved)) return [];
  const st = statSync(resolved);
  if (st.isDirectory()) {
    return globSync(GML_GLOB, { cwd: resolved })
      .map((f) => resolve(resolved, f))
      .sort();
  }
  return [resolved];
}

/** Splits `dir/*.gml` so Node's glob sees a relative pattern (absolute patterns are unreliable). */
function expandGlob(pattern: string, cwd: string): string[] {
  const normalized = pattern.replaceAll('\\', '/');
  const parts = normalized.split('/');
  const globAt = parts.findIndex((p) => looksLikeGlob(p));
  if (globAt === -1) return expandOne(pattern, cwd);
  const baseParts = parts.slice(0, globAt);
  const globParts = parts.slice(globAt);
  const absolutePattern = isAbsolute(pattern) || /^[A-Za-z]:/.test(pattern);
  const base = globAt === 0 ? cwd : absolutePattern ? baseParts.join(sep) : resolve(cwd, baseParts.join('/'));
  if (!existsSync(base)) return [];
  return globSync(globParts.join('/'), { cwd: base })
    .map((f) => resolve(base, f))
    .sort();
}

/** Paths that were requested but do not exist and are not globs that simply matched nothing. */
export function missingImportTargets(args: string[], cwd: string): string[] {
  const missing: string[] = [];
  for (const raw of args) {
    const arg = raw.trim();
    if (arg.length === 0 || arg === '--demo' || arg === '--' || looksLikeGlob(arg)) continue;
    const resolved = isAbsolute(arg) ? arg : resolve(cwd, arg);
    if (!existsSync(resolved)) missing.push(join(resolved));
  }
  return missing;
}

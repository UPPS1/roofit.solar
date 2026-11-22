import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  expandImportPaths,
  IMPORT_USAGE,
  isZipPath,
  LOD2_DEMO_DIR,
  missingImportTargets,
  zipImportMessage,
} from '../../src/lod2/paths';

describe('expandImportPaths (Windows globs, folders, --demo)', () => {
  it('expands a folder and a *.gml glob (cmd.exe does not)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lod2-paths-'));
    writeFileSync(join(dir, 'a.gml'), '<bldg:Building/>');
    writeFileSync(join(dir, 'b.gml'), '<bldg:Building/>');
    writeFileSync(join(dir, 'skip.txt'), 'nope');
    mkdirSync(join(dir, 'nested'));
    writeFileSync(join(dir, 'nested', 'c.xml'), '<bldg:Building/>');

    const fromDir = expandImportPaths([dir], dir);
    expect(fromDir.map((f) => f.slice(dir.length + 1).replaceAll('\\', '/')).sort()).toEqual([
      'a.gml',
      'b.gml',
      'nested/c.xml',
    ]);

    const fromGlob = expandImportPaths(['*.gml'], dir);
    expect(fromGlob).toHaveLength(2);
    expect(fromGlob.every((f) => /\.gml$/i.test(f))).toBe(true);

    const fromPrefixed = expandImportPaths([join(dir, '*.gml')], tmpdir());
    expect(fromPrefixed).toHaveLength(2);
  });

  it('--demo points at the bundled Land Board extracts', () => {
    const files = expandImportPaths(['--demo'], process.cwd());
    expect(files.length).toBeGreaterThanOrEqual(15);
    expect(files.every((f) => f.startsWith(LOD2_DEMO_DIR))).toBe(true);
    expect(files.some((f) => f.endsWith('kreutzwaldi-31-voru.gml'))).toBe(true);
  });

  it('lists missing concrete paths and rejects zips', () => {
    // join() gives the platform's separators (backslashes on Windows)
    expect(missingImportTargets(['/no/such/lod2.gml'], '/tmp')).toEqual([join('/no/such/lod2.gml')]);
    expect(isZipPath('hooned_lod2-Tallinn-citygml.zip')).toBe(true);
    expect(zipImportMessage('x.zip')).toContain('C:\\Users\\matti\\Documents\\roofit.solar');
    expect(IMPORT_USAGE).toContain('--demo');
    expect(IMPORT_USAGE).toContain('C:\\Users\\matti\\Documents\\roofit.solar');
  });
});

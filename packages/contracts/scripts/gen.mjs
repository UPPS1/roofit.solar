// contract:gen — generates everything in src/generated/ from openapi.yaml.
// Output is committed; CI checks it is up to date (`pnpm contract:gen && git diff --exit-code`).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';
import { parse } from 'yaml';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const specPath = resolve(root, 'openapi.yaml');
const outDir = resolve(root, 'src/generated');
const HEADER = '// GENERATED — do not edit. Run `pnpm contract:gen`.\n';

await mkdir(outDir, { recursive: true });

// 1. Parsed document (JSON) for runtime validation in the backend and fixture tests.
const doc = parse(await readFile(specPath, 'utf8'));
await writeFile(resolve(outDir, 'openapi.json'), JSON.stringify(doc, null, 2) + '\n');

// 2. TypeScript types: paths, components, operations.
const ast = await openapiTS(pathToFileURL(specPath));
await writeFile(resolve(outDir, 'schema.d.ts'), HEADER + astToString(ast));

// 3. Convenience aliases: `RoofRequestDetail` instead of `components['schemas']['RoofRequestDetail']`.
const names = Object.keys(doc.components?.schemas ?? {}).sort();
const aliases =
  HEADER +
  "import type { components } from './schema';\n\n" +
  names.map((n) => `export type ${n} = components['schemas']['${n}'];`).join('\n') +
  '\n';
await writeFile(resolve(outDir, 'aliases.ts'), aliases);

console.log(`contract:gen — v${doc.info.version}, ${names.length} schemas → src/generated/`);

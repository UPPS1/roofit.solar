// `pnpm --filter @roofit/api ai:try [roof-id] [--out <dir>]` — runs the roof refiner agent on a
// contract fixture roof (default pilliroo-11) without a database, and prints its review (AI-1).
// Costs real money (one Managed Agents session, capped by AI_BUDGET_CENTS, default 300 = $3).
// `--out <dir>` also saves the images the agent got.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import type { PanelLayout, Product, RoofMeasurement } from '@roofit/contracts';
import { buildRefinementContext } from '../ai/refiner/context';
import { refineRoof } from '../ai/refiner/refiner';
import { sdkSessions } from '../ai/refiner/session';
import { roofModelFromMeasurement } from '../modules/layouts/roof-model';
import { createMaaametOrthophoto } from '../providers/imagery/orthophoto';

try {
  process.loadEnvFile(new URL('../../../../.env', import.meta.url));
} catch {
  // no .env: use the environment as it is
}

const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const out = outAt >= 0 ? resolve(process.env.INIT_CWD ?? process.cwd(), args[outAt + 1] ?? '.') : null;
const roofId = args.find((a, i) => !a.startsWith('--') && i !== outAt + 1) ?? 'pilliroo-11';

const { ANTHROPIC_API_KEY, AI_AGENT_ID, AI_ENVIRONMENT_ID } = process.env;
if (!ANTHROPIC_API_KEY || !AI_AGENT_ID || !AI_ENVIRONMENT_ID) {
  console.error(
    'Needs ANTHROPIC_API_KEY, AI_AGENT_ID and AI_ENVIRONMENT_ID in .env (pnpm --filter @roofit/api ai:setup).',
  );
  process.exit(2);
}

const fixtures = fileURLToPath(new URL('../../../../packages/contracts/fixtures/', import.meta.url));
const read = <T>(rel: string): T => JSON.parse(readFileSync(resolve(fixtures, rel), 'utf8')) as T;
const measurement = read<RoofMeasurement>(`measurements/${roofId}.json`);
const layout = read<PanelLayout>(`layouts/${roofId}.json`);
const product = read<Product[]>('products.json').find((p) => p.id === layout.productId)!;

const imagery = createMaaametOrthophoto();
const ctx = await buildRefinementContext(
  { measurement, model: roofModelFromMeasurement(measurement), layout: { layout, product } },
  imagery,
);
if (out) {
  mkdirSync(out, { recursive: true });
  writeFileSync(resolve(out, `${roofId}-clean.jpg`), ctx.images.clean);
  writeFileSync(resolve(out, `${roofId}-annotated.jpg`), ctx.images.annotated);
  if (ctx.images.heights) writeFileSync(resolve(out, `${roofId}-heights.jpg`), ctx.images.heights);
  writeFileSync(resolve(out, `${roofId}-model.txt`), ctx.text);
}
console.log(ctx.text, '\n\nrunning the agent…');

const started = Date.now();
const result = await refineRoof(sdkSessions(new Anthropic()), ctx, imagery, {
  agentId: AI_AGENT_ID,
  environmentId: AI_ENVIRONMENT_ID,
  budgetCents: Number(process.env.AI_BUDGET_CENTS ?? 300),
  timeoutMs: Number(process.env.AI_TIMEOUT_SECONDS ?? 600) * 1000,
  title: `roof refinement try ${roofId}`,
  metadata: { roofId, source: 'ai:try' },
  log: { info: (o, m) => console.log(m, o), warn: (o, m) => console.warn(m, o) },
});
console.log(JSON.stringify({ ...result, seconds: Math.round((Date.now() - started) / 1000) }, null, 2));
if (out) writeFileSync(resolve(out, `${roofId}-result.json`), JSON.stringify(result, null, 2));

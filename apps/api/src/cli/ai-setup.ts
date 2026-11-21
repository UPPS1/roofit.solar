// `pnpm --filter @roofit/api ai:setup [--write-env]` — creates or updates the roof refiner agent and
// its environment on Claude Managed Agents (AI-1). Run once, and again after changing
// src/ai/refiner/agent-config.ts (the agent gets a new version; sessions use the latest).
//
// Needs ANTHROPIC_API_KEY in the repo root .env (never in git). With AI_AGENT_ID / AI_ENVIRONMENT_ID
// already set, the existing agent is updated instead of creating a new one. `--write-env` writes the
// ids (not the key) into the root .env; otherwise they are printed.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { ENVIRONMENT_NAME, agentDefinition } from '../ai/refiner/agent-config';

const envFile = fileURLToPath(new URL('../../../../.env', import.meta.url));
try {
  process.loadEnvFile(envFile);
} catch {
  // no .env: use the environment as it is
}

if (!process.env.ANTHROPIC_API_KEY) {
  console.error('ANTHROPIC_API_KEY is not set. Add it to the repo root .env (see .env.example).');
  process.exit(2);
}

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
const effort = (process.env.AI_EFFORT ?? 'high') as (typeof EFFORTS)[number];
if (!EFFORTS.includes(effort)) {
  console.error(`AI_EFFORT must be one of ${EFFORTS.join(', ')}`);
  process.exit(2);
}

const client = new Anthropic();

// The agent needs no sandbox tools; the environment exists because every session needs one.
// No package managers, no MCP servers, no hosts: nothing in it reaches the network.
let environmentId = process.env.AI_ENVIRONMENT_ID;
if (environmentId) {
  const env = await client.beta.environments.retrieve(environmentId);
  console.log(`environment ${env.id} (${env.name}) exists`);
} else {
  const env = await client.beta.environments.create({
    name: ENVIRONMENT_NAME,
    description: 'roofit.solar AI-1 roof refiner: no network, no packages',
    config: {
      type: 'cloud',
      networking: {
        type: 'limited',
        allow_package_managers: false,
        allow_mcp_servers: false,
        allowed_hosts: [],
      },
    },
  });
  environmentId = env.id;
  console.log(`environment ${env.id} created`);
}

const definition = agentDefinition({ effort });
let agentId = process.env.AI_AGENT_ID;
if (agentId) {
  const agent = await client.beta.agents.update(agentId, definition);
  console.log(`agent ${agent.id} updated → version ${agent.version}`);
} else {
  const agent = await client.beta.agents.create(definition);
  agentId = agent.id;
  console.log(`agent ${agent.id} created (version ${agent.version})`);
}

const values: Record<string, string> = { AI_AGENT_ID: agentId, AI_ENVIRONMENT_ID: environmentId };
if (process.argv.includes('--write-env')) {
  let text = '';
  try {
    text = readFileSync(envFile, 'utf8');
  } catch {
    // a new .env
  }
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}`;
    const re = new RegExp(`^${key}=.*$`, 'm');
    text = re.test(text) ? text.replace(re, line) : `${text.replace(/\n?$/, '\n')}${line}\n`;
  }
  writeFileSync(envFile, text);
  console.log(`wrote ${Object.keys(values).join(', ')} to ${envFile}`);
} else {
  console.log('\nAdd to the repo root .env:');
  for (const [key, value] of Object.entries(values)) console.log(`${key}=${value}`);
}
console.log('Then set AI_REFINEMENT=manual (admin starts it) or auto (after every measurement).');

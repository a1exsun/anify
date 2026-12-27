import { readFileSync } from 'node:fs';

import { ENGINE_MCP_CONTRACT_VERSION } from '../worker/contract.ts';

// Local Engine writes to Preview's remote UserStateDO. Both ends must use the
// same contract before any local gameplay request can mutate that state.
const { env } = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
const response = await fetch(`${env.local.vars.ANIFY_MEDIA_ORIGIN}/health`, {
  signal: AbortSignal.timeout(10_000),
});
if (!response.ok) {
  throw new Error(`Cannot verify Preview Engine contract: HTTP ${response.status}. Local development was not started.`);
}
const health = await response.json() as { contract_version?: unknown };
if (health.contract_version !== ENGINE_MCP_CONTRACT_VERSION) {
  throw new Error(
    `Preview Engine contract ${String(health.contract_version)} does not match local ${ENGINE_MCP_CONTRACT_VERSION}. `
    + 'Deploy the matching Preview Engine before starting local development; mixed versions can corrupt the remote test save.',
  );
}
console.log(`Preview Engine contract verified: ${ENGINE_MCP_CONTRACT_VERSION}`);

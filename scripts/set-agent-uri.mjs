// Anchor the badge-upgraded Agent Card hash on-chain (setAgentURI).
// Run AFTER the new agent-card.json is live at agent_uri on GitHub.
import { readFileSync } from 'node:fs';
import { initMcp, callTool } from '../lib/mcp.mjs';
import { loadAccount, sendContractUpdate, waitFinalized } from '../lib/concordium.mjs';
import { appendAudit } from '../lib/audit.mjs';

const account = loadAccount();
const cardMeta = JSON.parse(readFileSync(new URL('../card-meta.json', import.meta.url), 'utf8'));

await initMcp();
const build = await callTool('build_set_agent_uri', {
  network: 'testnet',
  sender: account.accountAddress,
  token_id: cardMeta.token_id,
  agent_uri: cardMeta.agent_uri,
  metadata_hash_hex: cardMeta.sha256,
});
console.log('build:', JSON.stringify(build).slice(0, 400));

const tx = await sendContractUpdate({
  account,
  contractIndex: build.contract_address.index,
  receiveName: build.receive_name,
  parameterHex: build.parameter_hex,
  energy: build.suggested_energy ?? 30000,
});
console.log('setAgentURI tx:', tx);
await waitFinalized(tx);
appendAudit('card.hash_anchored', { tx, hash: cardMeta.sha256, token_id: cardMeta.token_id });
console.log('anchored + audit record appended');

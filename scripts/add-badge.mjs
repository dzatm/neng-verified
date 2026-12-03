// Add the Verified by Concordium badge (with real token address) to the hosted Agent Card,
// then anchor the new card hash on-chain via setAgentURI.
import { writeFileSync, readFileSync } from 'node:fs';
import { initMcp, callTool } from '../lib/mcp.mjs';
import { loadAccount, sendContractUpdate, waitFinalized } from '../lib/concordium.mjs';

const account = loadAccount();
const registration = JSON.parse(readFileSync(new URL('../registration.json', import.meta.url), 'utf8'));
const agent = registration.agents.agents[0];
const cardMeta = JSON.parse(readFileSync(new URL('../card-meta.json', import.meta.url), 'utf8'));

await initMcp();
const badgeResult = await callTool('build_agent_badge', {
  network: 'testnet',
  owner_account: account.accountAddress,
  token_id: agent.token_id,
  card_url: cardMeta.agent_uri,
});
console.log('badge result keys:', Object.keys(badgeResult));
const newCardJson = badgeResult.agent_card_json ?? badgeResult.card_json;
const newHash = badgeResult.metadata_hash_hex ?? badgeResult.sha256;
console.log('new hash:', newHash, '| token_address:', badgeResult.token_address);

writeFileSync(new URL('../agent-card.json', import.meta.url), newCardJson);
writeFileSync(
  new URL('../card-meta.json', import.meta.url),
  JSON.stringify(
    { agent_uri: cardMeta.agent_uri, sha256: newHash, token_address: badgeResult.token_address, token_id: agent.token_id },
    null,
    2
  )
);
console.log('agent-card.json updated locally — MUST re-upload to GitHub before setAgentURI verification');

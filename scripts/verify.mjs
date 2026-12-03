// Verify Neng's on-chain identity: badge check + Agent Card hash verification (MCP tools).
import { readFileSync } from 'node:fs';
import { initMcp, callTool } from '../lib/mcp.mjs';
import { appendAudit } from '../lib/audit.mjs';

const cardMeta = JSON.parse(readFileSync(new URL('../card-meta.json', import.meta.url), 'utf8'));
const badge = cardMeta.token_address;
console.log('badge (token address):', badge, '| token_id:', cardMeta.token_id);

await initMcp();
const check = await callTool('check_badge', { network: 'testnet', id: badge });
console.log('\ncheck_badge:', JSON.stringify(check, null, 1).slice(0, 2500));

const verify = await callTool('verify_agent_card', { network: 'testnet', token_id: cardMeta.token_id });
console.log('\nverify_agent_card:', JSON.stringify(verify, null, 1).slice(0, 1200));

appendAudit('badge.verified', { badge, cardMatch: verify?.match ?? null });
console.log('\naudit record appended');

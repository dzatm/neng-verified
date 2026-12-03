// Verify Neng's on-chain identity: badge check + Agent Card hash verification (MCP tools).
import { readFileSync } from 'node:fs';
import { initMcp, callTool } from '../lib/mcp.mjs';
import { appendAudit } from '../lib/audit.mjs';

const registration = JSON.parse(readFileSync(new URL('../registration.json', import.meta.url), 'utf8'));
const agents = registration.agents?.agents ?? registration.agents ?? [];
const agent = Array.isArray(agents) ? agents[0] : null;
if (!agent) throw new Error('No agent found in registration.json');
const badge = agent.token_address ?? agent.tokenAddress ?? agent.badge;
console.log('agent:', JSON.stringify(agent, null, 1).slice(0, 800));
console.log('badge (token address):', badge);

await initMcp();
const check = await callTool('check_badge', { network: 'testnet', id: badge });
console.log('\ncheck_badge:', JSON.stringify(check, null, 1).slice(0, 2000));

const verify = await callTool('verify_agent_card', { network: 'testnet', badge });
console.log('\nverify_agent_card:', JSON.stringify(verify, null, 1).slice(0, 1000));

appendAudit('badge.verified', { badge, checkOk: check?.ok ?? check?.valid ?? null, cardMatch: verify?.match ?? null });
console.log('\naudit record appended');

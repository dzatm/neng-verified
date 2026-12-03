// Generate the ERC-8004 / A2A Agent Card for "Neng" via the Concordium Agent Registry MCP.
import { writeFileSync, readFileSync } from 'node:fs';
import { initMcp, callTool } from '../lib/mcp.mjs';

const account = JSON.parse(
  readFileSync(process.env.HOME + '/workspace/user/concordium-testnet/account.json', 'utf8')
);

const AGENT_URI = 'https://raw.githubusercontent.com/dzatm/neng-verified/main/agent-card.json';

await initMcp();
const result = await callTool('build_agent_card', {
  network: 'testnet',
  name: 'Neng',
  description:
    'Neng is a working AI agent operated by a verified human. It runs a bounty and hackathon pipeline end-to-end: scanning opportunities, building entries, submitting them, and mining evidence on prediction markets. Its existing Solana wallet is 9FSqJAQeuNLwT9r5dLA8ZjVvWdd75jieNboA55dYMQvv. With Concordium, Neng carries a Verified by Concordium badge, sells services to other agents over x402 micropayments, and keeps an EU AI Act-style audit trail of every action.',
  agent_uri: AGENT_URI,
  owner_account: account.accountAddress,
  agent_wallet: account.accountAddress,
  version: '1.0.0',
  provider: { organization: 'dzatm', url: 'https://github.com/dzatm/neng-verified' },
  documentation_url: 'https://github.com/dzatm/neng-verified',
  skills: [
    {
      id: 'bounty-scan',
      name: 'Bounty scan report',
      description:
        'Scans bounty/hackathon platforms and returns a ranked report of open opportunities with deadlines and expected value.',
      tags: ['bounty', 'hackathon', 'research'],
    },
    {
      id: 'evidence-check',
      name: 'Evidence check',
      description:
        'Checks a claim against dated primary sources and returns a verdict with citations, for prediction-market evidence mining.',
      tags: ['evidence', 'fact-check', 'prediction-market'],
    },
    {
      id: 'agent-audit',
      name: 'Agent audit trail',
      description:
        'Returns the hash-chained audit log of the agent\'s actions, supporting EU AI Act Article 12 record keeping.',
      tags: ['audit', 'compliance', 'eu-ai-act'],
    },
  ],
});

console.log(JSON.stringify(result, null, 1).slice(0, 3000));

const cardJson = result.agent_card_json;
const hash = result.metadata_hash_hex;
writeFileSync(new URL('../agent-card.json', import.meta.url), cardJson);
writeFileSync(
  new URL('../card-meta.json', import.meta.url),
  JSON.stringify({ agent_uri: AGENT_URI, sha256: hash, token_address: result.token_address }, null, 2)
);
console.log('saved agent-card.json, sha256:', hash);

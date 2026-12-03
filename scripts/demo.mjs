// End-to-end demo of "Neng, Verified" on Concordium testnet:
//  1. Verify the agent's on-chain badge (CIS-8004 + Verified by Concordium).
//  2. A buyer agent hits Neng's x402 endpoint -> HTTP 402 payment required.
//  3. Buyer pays 1 CCD (transfer-with-memo) -> server verifies on-chain -> report served.
//  4. Show the hash-chained audit trail and anchor its head on-chain.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { initMcp, callTool } from '../lib/mcp.mjs';
import { loadAccount, sendTransferWithMemo, waitFinalized } from '../lib/concordium.mjs';
import { verifyLog } from '../lib/audit.mjs';

const KEYDIR = process.env.HOME + '/workspace/user/concordium-testnet';
const buyer = JSON.parse(readFileSync(KEYDIR + '/buyer-account.json', 'utf8'));
const registration = JSON.parse(readFileSync(new URL('../registration.json', import.meta.url), 'utf8'));
const agents = registration.agents?.agents ?? registration.agents ?? [];
const badge = (Array.isArray(agents) ? agents[0] : agents)?.token_address;

const log = (...a) => console.log('\n>>>', ...a);

// 1. Badge verification
log('STEP 1 — Verify Neng\'s Verified by Concordium badge on-chain');
await initMcp();
const check = await callTool('check_badge', { network: 'testnet', id: badge });
console.log(JSON.stringify(check, null, 1).slice(0, 1200));

// 2. Start x402 server
log('STEP 2 — Start Neng\'s x402 service');
const server = spawn('node', ['server/x402-server.mjs'], {
  cwd: new URL('..', import.meta.url).pathname,
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stdout.on('data', (d) => process.stdout.write('[server] ' + d));
server.stderr.on('data', (d) => process.stderr.write('[server] ' + d));
await new Promise((r) => setTimeout(r, 3000));

// 3. Request without payment -> 402
log('STEP 3 — Buyer requests /bounty-scan without payment');
let res = await fetch('http://localhost:4021/bounty-scan');
let body = await res.json();
console.log('HTTP', res.status, JSON.stringify(body, null, 1));
const req = body.accepts[0];

// 4. Pay
log('STEP 4 — Buyer pays', Number(req.amountMicroCcd) / 1e6, 'CCD with memo', req.memo);
const payTx = await sendTransferWithMemo({
  account: buyer,
  to: req.recipient,
  microCcd: BigInt(req.amountMicroCcd),
  memo: req.memo,
});
console.log('payment tx:', payTx);
await waitFinalized(payTx);
console.log('payment finalized');

// 5. Retry with payment proof
log('STEP 5 — Buyer retries with X-Payment header');
res = await fetch('http://localhost:4021/bounty-scan', {
  headers: { 'X-Payment': payTx, 'X-Payment-Memo': req.memo },
});
body = await res.json();
console.log('HTTP', res.status, JSON.stringify(body, null, 1).slice(0, 1200));

// 6. Audit trail
log('STEP 6 — Audit trail (EU AI Act Art. 12 style)');
res = await fetch('http://localhost:4021/audit');
body = await res.json();
console.log('chain verification:', body.verification);
for (const r of body.records.slice(-6)) console.log(' ', r.seq, r.ts, r.action, r.hash.slice(0, 12) + '…');

server.kill();
console.log('\nDEMO COMPLETE');
process.exit(0);

// x402-style micropayment server for Neng's agent services (Concordium testnet).
//
// Flow (x402 pattern adapted to Concordium):
//   1. Client requests a paid resource without payment -> HTTP 402 + payment requirements
//      (amount in microCCD, recipient = agent wallet, memo = one-time nonce).
//   2. Client pays with a Concordium transfer-with-memo to the agent wallet.
//   3. Client retries with header `X-Payment: <transactionHash>`.
//   4. Server verifies on-chain: finalized transfer to the agent wallet, amount >= price,
//      memo matches the issued nonce. Then serves the resource.
// Every step is written to the hash-chained audit log (EU AI Act Art. 12 style records).
//
// Endpoints:
//   GET /bounty-scan   (paid: 1 CCD)  -> ranked bounty report (demo data)
//   GET /evidence-check?claim=... (paid: 1 CCD) -> verdict stub with audit record
//   GET /audit         (free)         -> audit chain + verification
//   GET /agent-card    (free)         -> the ERC-8004 Agent Card
//   GET /health        (free)
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as sdk from '@concordium/web-sdk';
import { client, loadAccount } from '../lib/concordium.mjs';
import { appendAudit, readLog, verifyLog } from '../lib/audit.mjs';

const account = loadAccount();
const PRICE_MICROCCD = 1_000_000n; // 1 CCD
const pendingNonces = new Map(); // nonce -> { resource, issuedAt }
const spentTx = new Set();

function json(res, code, obj, headers = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(obj, null, 2));
}

function paymentRequired(res, resource) {
  const nonce = 'neng-x402-' + randomBytes(8).toString('hex');
  pendingNonces.set(nonce, { resource, issuedAt: Date.now() });
  appendAudit('x402.payment_required', { resource, nonce, priceMicroCcd: PRICE_MICROCCD.toString() });
  json(
    res,
    402,
    {
      error: 'Payment Required',
      accepts: [
        {
          scheme: 'concordium-transfer-memo',
          network: 'concordium-testnet',
          amountMicroCcd: PRICE_MICROCCD.toString(),
          recipient: account.accountAddress,
          memo: nonce,
          resource,
          description: 'Pay with a Concordium testnet transfer-with-memo, then retry with header X-Payment: <txHash>',
        },
      ],
    },
    { 'X-Payment-Required': 'concordium-transfer-memo' }
  );
}

async function verifyPayment(txHash, expectedMemo) {
  if (spentTx.has(txHash)) return { ok: false, reason: 'payment already spent' };
  const status = await client.getBlockItemStatus(sdk.TransactionHash.fromHexString(txHash));
  if (status?.status !== 'finalized') return { ok: false, reason: 'not finalized' };
  const summary = status.outcome?.summary;
  if (!summary || summary.transactionType !== 'transferWithMemo') {
    return { ok: false, reason: 'not a transferWithMemo' };
  }
  if (String(summary.transfer?.to) !== account.accountAddress) return { ok: false, reason: 'recipient mismatch' };
  const memoHex = Buffer.from(expectedMemo).toString('hex');
  if (String(summary.memo?.memo) !== memoHex) return { ok: false, reason: 'memo mismatch' };
  const amountMicro = summary.transfer.amount?.microCcdAmount ?? BigInt(summary.transfer.amount);
  if (amountMicro < PRICE_MICROCCD) return { ok: false, reason: 'amount below price' };
  return { ok: true, payer: String(summary.sender), amount: amountMicro.toString() };
}

async function handlePaid(req, res, resource, produce) {
  const txHash = req.headers['x-payment'];
  if (!txHash) return paymentRequired(res, resource);
  // Find which nonce this payment claims: client may send X-Payment-Memo, else try all pending.
  const claimedMemo = req.headers['x-payment-memo'];
  const candidates = claimedMemo ? [claimedMemo] : [...pendingNonces.keys()];
  let lastReason = 'no pending nonce matched';
  for (const memo of candidates) {
    if (!pendingNonces.has(memo)) continue;
    const v = await verifyPayment(txHash, memo);
    if (!v.ok) lastReason = v.reason;
    if (v.ok) {
      spentTx.add(txHash);
      pendingNonces.delete(memo);
      appendAudit('x402.payment_verified', { resource, txHash, memo });
      const result = produce();
      appendAudit('service.served', { resource, txHash });
      return json(res, 200, { paid: true, txHash, result });
    }
  }
  appendAudit('x402.payment_rejected', { resource, txHash, reason: lastReason });
  return json(res, 402, { error: 'Payment not verified', reason: lastReason, txHash });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/health') return json(res, 200, { ok: true, agent: 'Neng', network: 'concordium-testnet' });
    if (url.pathname === '/agent-card') {
      const card = readFileSync(new URL('../agent-card.json', import.meta.url), 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(card);
    }
    if (url.pathname === '/audit') {
      return json(res, 200, { verification: verifyLog(), records: readLog() });
    }
    if (url.pathname === '/bounty-scan') {
      return await handlePaid(req, res, '/bounty-scan', () => ({
        generatedAt: new Date().toISOString(),
        opportunities: [
          { name: 'Concordium Trusted Agents Hackathon', prize: '1M CCD x3', deadline: '2026-12-09T23:59:00Z', fit: 'high' },
          { name: 'ETHGlobal Agentic Markets', prize: 'sponsor prizes', deadline: '2026-12-07T00:00:00+07:00', fit: 'high' },
          { name: 'Gnome Tavern (GNOT)', prize: '40,000 GNOT pool', deadline: '2026-12-18', fit: 'medium' },
        ],
        note: 'Demo report produced by Neng after x402 payment.',
      }));
    }
    if (url.pathname === '/evidence-check') {
      const claim = url.searchParams.get('claim') ?? '';
      return await handlePaid(req, res, '/evidence-check', () => ({
        claim,
        verdict: 'insufficient-evidence',
        method: 'Dated primary sources required; headline polls are duplicates and score zero.',
        checkedAt: new Date().toISOString(),
      }));
    }
    return json(res, 404, { error: 'not found' });
  } catch (e) {
    return json(res, 500, { error: e.message });
  }
});

const PORT = process.env.PORT ?? 4021;
server.listen(PORT, () => {
  appendAudit('server.started', { port: PORT, wallet: account.accountAddress });
  console.log(`Neng x402 server listening on http://localhost:${PORT}`);
  console.log('Agent wallet (Concordium testnet):', account.accountAddress);
});

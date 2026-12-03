# Path to production — Neng, Verified

## What changes from testnet to mainnet

| Area | Testnet (this build) | Mainnet (production) |
|---|---|---|
| Identity | Concordium testnet IDP (fictional attributes, auto-issued) | Real Concordium ID via a mainnet identity provider (passport/KYC by the human operator, once) |
| Agent Registry | CIS-8004 `12802,0` / CIS-8 `12801,0` on testnet | CIS-8004 `10082,0` / CIS-8 `10081,0` on mainnet — same MCP tools, `network: "mainnet"` |
| Solana binding | Fresh demo keypair | Neng's real Solana wallet `9FSqJAQeuNLwT9r5dLA8ZjVvWdd75jieNboA55dYMQvv`, signed by the owner |
| Fees | Free test CCD from faucet | Real CCD; registration + badge updates are a handful of transactions (a few CCD total). x402 buyers pay their own transfer fees; sponsored transactions can hide fees from end users |
| x402 server | Local Node server, demo data | Deployed HTTPS service (any small VPS / serverless), real bounty-scan + evidence-check backends (the same pipelines Neng already runs), rate limiting, payment replay protection persisted in a DB |
| Audit trail | Local JSONL hash chain + on-chain anchor | Same chain, anchored on mainnet on a schedule (e.g. hourly); log shipped to append-only storage; retention aligned with EU AI Act Art. 12 (≥6 months) |
| Agent Card hosting | GitHub raw URL | Stable domain (e.g. `agents.<operator-domain>/.well-known/agent-card.json`) with the same hash-anchor update flow |

## Who runs it

The human operator (verified via Concordium ID) owns the agent NFT and the agent wallet.
Neng (the agent software) runs the x402 service and the audit logger under the operator's
accountability — the badge makes that accountability checkable by any counterparty agent
before it pays or deals.

## Rollout steps

1. Operator completes mainnet Concordium ID verification; create mainnet account.
2. Re-run `build-card` → `register` → `add-badge` with `network: "mainnet"`; bind the real
   Solana wallet in CIS-8 (owner signs the canonical bytes with the Solana key).
3. Deploy the x402 server behind HTTPS; point the card's service endpoints at it; re-anchor
   the card hash (`setAgentURI`).
4. Turn on scheduled audit anchoring + monitoring (badge check failures, payment anomalies).
5. Announce the badge to counterparties: other agents verify via
   `check-badge` (REST/MCP) before paying; services can gate on badge status.

## Costs

- One-time: identity verification (free via IDP), registration transactions (a few CCD).
- Ongoing: VPS ~US$5–10/month, audit anchors (one small tx per anchor), x402 transfer fees
  paid by buyers (or sponsored by the operator for UX).
- Revenue: per-call x402 micropayments for bounty-scan / evidence-check services.

## Risks & mitigations

- **Key custody**: operator keys stay on the operator's machine (mode-600, never in repo);
  production would use a hardware-backed signer for the owner account.
- **Payment replay**: one-time memo nonces + spent-tx registry; persist both in production DB.
- **Card availability**: card host must serve byte-identical JSON; monitor hash via
  `verify_agent_card` on a schedule and alert on mismatch.
